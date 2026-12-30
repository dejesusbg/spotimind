"""Export the static cortex mesh used by the 3D viewer: data/mesh/cortex.{json,bin}.

The shape is fsaverage6 (nilearn): the real folded cortex, partly inflated so the regions hidden
inside the folds can be seen. The colours come from the Schaefer-400 regions, the same ones the
timelines use, so a finer mesh needs no new predictions. Borders between regions are cut through the
triangles: every vertex belongs to exactly one region and no colour is blended across a border.
Layout is specified in docs/DATA_CONTRACT.md.

    uv run --with nilearn --with nibabel scripts/export_mesh.py --out data/mesh
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from atlas import N_PARCELS, VERTICES_PER_HEMI, load_schaefer

SPACE = "fsaverage6"
INFLATION = 0.3  # 0 = folded cortex (pial), 1 = fully inflated
BORDER_SMOOTHING = 4  # rounds of neighbour averaging (about 2 mm each) that take the zigzag out of region borders
GAP_MM = 8.0

Hemisphere = dict[str, np.ndarray]  # positions, normals, shade, parcel, faces


def neighbour_average(faces: np.ndarray, n: int):
    """Sparse matrix that replaces each vertex's value by the mean of itself and its neighbours."""
    from scipy import sparse

    i = np.concatenate([faces[:, 0], faces[:, 1], faces[:, 2]])
    j = np.concatenate([faces[:, 1], faces[:, 2], faces[:, 0]])
    a = sparse.coo_matrix((np.ones(i.size, np.float32), (i, j)), shape=(n, n))
    a = ((a + a.T) > 0).astype(np.float32) + sparse.identity(n, dtype=np.float32, format="csr")
    return sparse.diags(1 / np.asarray(a.sum(1)).ravel()) @ a


def vertex_normals(positions: np.ndarray, faces: np.ndarray) -> np.ndarray:
    a, b, c = (positions[faces[:, k]] for k in range(3))
    face_normals = np.cross(b - a, c - a)  # length = twice the area, so big triangles weigh more
    out = np.zeros_like(positions)
    for k in range(3):
        np.add.at(out, faces[:, k], face_normals)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)


def cut_borders(faces: np.ndarray, membership: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Split every triangle that spans several regions along the line where their memberships are equal.

    `membership` [V, R] says how much each vertex belongs to each region. Returns the new faces, plus for each
    vertex its region and the three original vertices and weights it is interpolated from.
    """
    n = membership.shape[0]
    region = membership.argmax(1)
    sources = [np.stack([np.arange(n)] * 3, 1)]
    weights = [np.tile(np.float32([1, 0, 0]), (n, 1))]
    regions = [region]
    corner = region[faces]
    mixed = ~((corner[:, 0] == corner[:, 1]) & (corner[:, 1] == corner[:, 2]))
    new_faces: list[tuple[int, int, int]] = []
    extra_sources: list[tuple[int, int, int]] = []
    extra_weights: list[tuple[float, float, float]] = []
    extra_regions: list[int] = []
    seen: dict[tuple[int, int, int], int] = {}

    def add(src, w, r) -> int:
        extra_sources.append(src)
        extra_weights.append(w)
        extra_regions.append(r)
        return n + len(extra_sources) - 1

    def crossing(i: int, j: int) -> float:
        """Position of the border on edge i < j, as the weight of j. Depends only on the edge, so triangles agree."""
        a, b = region[i], region[j]
        di, dj = membership[i, a] - membership[i, b], membership[j, b] - membership[j, a]
        return float(np.clip(di / max(di + dj, 1e-9), 0.03, 0.97))

    def on_edge(i: int, j: int, r: int) -> int:
        i, j = min(i, j), max(i, j)
        if (i, j, r) not in seen:
            t = crossing(i, j)
            seen[i, j, r] = add((i, j, j), (1 - t, t, 0.0), r)
        return seen[i, j, r]

    for tri in faces[mixed].tolist():
        r = [int(region[v]) for v in tri]
        if len(set(r)) == 3:
            # Three regions meet: each corner keeps the part up to the middle of the three crossings.
            w = {v: 0.0 for v in tri}
            for k in range(3):
                i, j = sorted((tri[k], tri[(k + 1) % 3]))
                t = crossing(i, j)
                w[i] += (1 - t) / 3
                w[j] += t / 3
            for k in range(3):
                v, after, before = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
                centre = add(tuple(tri), tuple(w[x] for x in tri), r[k])
                p, q = on_edge(v, after, r[k]), on_edge(before, v, r[k])
                new_faces += [(v, p, centre), (v, centre, q)]
        else:
            k = next(k for k in range(3) if r[(k + 1) % 3] == r[(k + 2) % 3])  # the odd corner out
            x, y, z = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
            rx, ry = int(region[x]), int(region[y])
            new_faces.append((x, on_edge(x, y, rx), on_edge(x, z, rx)))
            new_faces += [(on_edge(x, y, ry), y, z), (on_edge(x, y, ry), z, on_edge(x, z, ry))]

    return (
        np.concatenate([faces[~mixed], np.array(new_faces)]).astype(np.uint32),
        np.concatenate(regions + [np.array(extra_regions)]),
        np.concatenate(sources + [np.array(extra_sources)]),
        np.concatenate(weights + [np.array(extra_weights, np.float32)]),
    )


def build_hemisphere(side: str, parcel: np.ndarray, inflation: float) -> Hemisphere:
    from nilearn import datasets, surface

    fs = datasets.fetch_surf_fsaverage(SPACE)
    pial = surface.load_surf_mesh(fs[f"pial_{side}"])
    folded = np.asarray(pial.coordinates, np.float32)
    faces = np.asarray(pial.faces, np.int64)
    inflated = np.asarray(surface.load_surf_mesh(fs[f"infl_{side}"]).coordinates, np.float32)
    # Bring the inflated surface to the size and place of the folded one, then mix them.
    inflated = (inflated - inflated.mean(0)) * (folded.std() / inflated.std()) + folded.mean(0)
    positions = (1 - inflation) * folded + inflation * inflated
    normals = vertex_normals(positions, faces)
    # Fold depth: 1 on the ridges, 0 at the bottom of the folds. FreeSurfer's sulc is positive inside them.
    depth = np.asarray(surface.load_surf_data(fs[f"sulc_{side}"]), np.float32)
    shade = np.clip(0.5 - depth / 2, 0, 1)

    ids, local = np.unique(parcel, return_inverse=True)  # the medial wall (-1) counts as a region here
    membership = np.eye(len(ids), dtype=np.float32)[local]
    average = neighbour_average(faces, len(parcel))
    for _ in range(BORDER_SMOOTHING):
        membership = average @ membership
    moved = (membership.argmax(1) != local).mean()
    assert np.unique(membership.argmax(1)).size == len(ids), "border smoothing removed a region"
    print(f"{side}: border smoothing moved {moved:.1%} of vertices to a neighbouring region")

    faces, region, source, weight = cut_borders(faces, membership)
    mix = lambda values: np.einsum("vk,vkc->vc", weight, values[source])  # noqa: E731
    normals = mix(normals)
    return {
        "positions": mix(positions),
        "normals": normals / np.linalg.norm(normals, axis=1, keepdims=True),
        "shade": mix(shade[:, None])[:, 0],
        "parcel": ids[region].astype(np.int16),
        "faces": faces,
    }


def build_cortex(cache: Path, inflation: float = INFLATION) -> tuple[Hemisphere, int]:
    """The whole cortex, plus how many of its vertices are in the left hemisphere (they come first)."""
    parcel, names = load_schaefer(cache, SPACE)
    assert names == load_schaefer(cache)[1], "regions differ from the fsaverage5 ones the timelines use"
    n = VERTICES_PER_HEMI[SPACE]
    left, right = (build_hemisphere(s, p, inflation) for s, p in (("left", parcel[:n]), ("right", parcel[n:])))
    # Leave a gap of GAP_MM between the hemispheres, then centre the bounding box.
    left["positions"][:, 0] -= left["positions"][:, 0].max() + GAP_MM / 2
    right["positions"][:, 0] -= right["positions"][:, 0].min() - GAP_MM / 2
    n_left = len(left["parcel"])
    right["faces"] = right["faces"] + np.uint32(n_left)
    cortex = {k: np.concatenate([left[k], right[k]]) for k in left}
    p = cortex["positions"]
    cortex["positions"] = p - (p.max(0) + p.min(0)) / 2
    return cortex, n_left


def write_mesh(out: Path, positions: np.ndarray, faces: np.ndarray, parcel: np.ndarray, space: str, surface_name: str,
               n_parcels: int, normals: np.ndarray | None = None, shade: np.ndarray | None = None, n_left: int | None = None) -> None:
    out.mkdir(parents=True, exist_ok=True)
    blobs = {
        "positions": np.ascontiguousarray(positions, "<f4"),
        "faces": np.ascontiguousarray(faces, "<u4"),
        "parcel": np.ascontiguousarray(parcel, "<i2"),
    }
    # Optional parts: the viewer computes plain normals and skips the shading when they are missing.
    if normals is not None:
        blobs["normals"] = np.ascontiguousarray(np.round(normals * 32767), "<i2")
    if shade is not None:
        blobs["shade"] = np.ascontiguousarray(np.round(shade * 255), "u1")
    item = {"positions": 3, "faces": 3, "parcel": 1, "normals": 3, "shade": 1}
    buffers, offset = {}, 0
    with open(out / "cortex.bin", "wb") as f:
        for name, arr in blobs.items():
            data = arr.tobytes()
            buffers[name] = {"offset": offset, "count": int(arr.size), "dtype": str(arr.dtype.newbyteorder("=").name), "item_size": item[name]}
            f.write(data)
            offset += len(data)
            pad = (-offset) % 4  # keep every buffer 4-byte aligned for typed-array views
            f.write(b"\0" * pad)
            offset += pad
    n_v = positions.shape[0]
    half = n_v // 2 if n_left is None else n_left
    desc = {
        "space": space,
        "surface": surface_name,
        "n_vertices": int(n_v),
        "n_faces": int(faces.shape[0]),
        "hemispheres": {"left": {"vertex_start": 0, "vertex_count": half},
                        "right": {"vertex_start": half, "vertex_count": n_v - half}},
        "n_parcels": n_parcels,
        "buffers": buffers,
    }
    (out / "cortex.json").write_text(json.dumps(desc, indent=2))


def write_cortex(out: Path, cache: Path, inflation: float = INFLATION) -> Hemisphere:
    cortex, n_left = build_cortex(cache, inflation)
    write_mesh(out, cortex["positions"], cortex["faces"], cortex["parcel"], SPACE, f"pial, {inflation:.0%} inflated",
               N_PARCELS, cortex["normals"], cortex["shade"], n_left)
    return cortex


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=Path("data/mesh"))
    ap.add_argument("--cache", type=Path, default=Path(".cache/atlas"))
    ap.add_argument("--inflation", type=float, default=INFLATION, help="0 = folded, 1 = fully inflated")
    args = ap.parse_args()
    cortex = write_cortex(args.out, args.cache, args.inflation)
    size = (args.out / "cortex.bin").stat().st_size / 1e6
    print(f"wrote {args.out}/cortex.json + cortex.bin ({size:.1f} MB): {len(cortex['parcel'])} vertices, "
          f"{len(cortex['faces'])} faces, {len(np.unique(cortex['parcel'])) - 1} regions")


if __name__ == "__main__":
    main()
