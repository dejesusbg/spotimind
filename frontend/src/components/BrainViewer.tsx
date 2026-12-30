"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import type { Mesh, Timeline } from "@/lib/api";
import { INFERNO_LINEAR, colorParcels, sampleTimeline, toLinear } from "@/lib/brain";

export type ViewPreset = "left" | "right" | "top" | "back";
/** `turn` goes up on every press, so pressing the same side again undoes a drag. */
export type View = { side: ViewPreset; turn: number };

// fsaverage coordinates are RAS (x right, y anterior, z superior). The mesh group is rotated
// -90° about X so z points up on screen; after that, anterior points toward -Z.
// Each view is the direction the camera looks from.
const VIEWS: Record<ViewPreset, THREE.Vector3> = {
  left: new THREE.Vector3(-1, 0.08, -0.03).normalize(),
  right: new THREE.Vector3(1, 0.08, -0.03).normalize(),
  top: new THREE.Vector3(0, 1, 0.003).normalize(),
  back: new THREE.Vector3(0, 0.12, 1).normalize(),
};
const FOV = 26;
const FILL = 0.97; // share of the canvas the brain takes up

// Colours are given to three.js in linear light, so what you see matches the CSS colours of the map.
const MEDIAL_WALL = [0.3, 0.29, 0.34].map(toLinear);
const UNFOCUSED = [0.23, 0.22, 0.27].map(toLinear);
// How much darker the bottom of a fold is than a ridge. Ridges keep the exact colour of the scale.
const FOLD_SHADING = 0.6;
// three.js shows a surface's own colour when the light on it adds up to π; these two do, on whatever faces the camera.
const AMBIENT_LIGHT = 1.7;
const FACING_LIGHT = 1.6;

type Props = {
  mesh: Mesh;
  timeline: Timeline | null;
  range: [number, number];
  audioRef: RefObject<HTMLAudioElement | null>;
  view: View;
  /** Regions to keep in colour; the rest turn grey. Null shows everything. */
  focus: number[] | null;
};

type Drawn = { t: number; timeline: Timeline | null; range: [number, number] | null; focus: number[] | null };

function CortexMesh({ mesh, timeline, range, audioRef, focus }: Omit<Props, "view">) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
    g.setIndex(new THREE.BufferAttribute(mesh.faces, 1));
    const colors = new Float32Array(mesh.nVertices * 3);
    for (let v = 0; v < mesh.nVertices; v++) colors.set(MEDIAL_WALL, v * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    if (mesh.normals) g.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3, true));
    else g.computeVertexNormals();
    return g;
  }, [mesh]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Scratch buffers, allocated once per mesh: no allocations inside the frame loop.
  const scratch = useMemo(
    () => ({
      values: new Float32Array(mesh.nParcels),
      rgb: new Float32Array(mesh.nParcels * 3),
      light: Float32Array.from({ length: mesh.nVertices }, (_, v) => (mesh.shade ? 1 - FOLD_SHADING * (1 - mesh.shade[v] / 255) : 1)),
    }),
    [mesh],
  );
  const inFocus = useMemo(() => {
    if (!focus) return null;
    const mask = new Uint8Array(mesh.nParcels);
    for (const p of focus) mask[p] = 1;
    return mask;
  }, [mesh, focus]);
  const drawn = useRef<Drawn>({ t: -1, timeline: null, range: null, focus: null });

  useFrame(() => {
    const colorAttr = geometry.getAttribute("color") as THREE.BufferAttribute;
    const colors = colorAttr.array as Float32Array;
    const t = audioRef.current?.currentTime ?? 0;
    const prev = drawn.current;
    if (prev.timeline === timeline && prev.range === range && prev.focus === focus && Math.abs(prev.t - t) < 1 / 60) return;
    prev.t = t;
    prev.timeline = timeline;
    prev.range = range;
    prev.focus = focus;

    if (timeline) {
      sampleTimeline(timeline, t, scratch.values);
      colorParcels(scratch.values, range[0], range[1], scratch.rgb, INFERNO_LINEAR);
    }
    const { parcel } = mesh;
    const { rgb, light } = scratch;
    for (let v = 0; v < mesh.nVertices; v++) {
      const p = parcel[v];
      const o = v * 3;
      const k = light[v];
      const flat = p < 0 || !timeline ? MEDIAL_WALL : inFocus && !inFocus[p] ? UNFOCUSED : null;
      colors[o] = k * (flat ? flat[0] : rgb[p * 3]);
      colors[o + 1] = k * (flat ? flat[1] : rgb[p * 3 + 1]);
      colors[o + 2] = k * (flat ? flat[2] : rgb[p * 3 + 2]);
    }
    colorAttr.needsUpdate = true;
  });

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial vertexColors roughness={0.85} metalness={0} />
    </mesh>
  );
}

/** Where to put the camera so the brain, seen from direction `from`, is centred and fills the canvas. */
function fitCamera(mesh: Mesh, center: THREE.Vector3, from: THREE.Vector3, aspect: number) {
  const across = new THREE.Vector3(0, 1, 0).cross(from).normalize();
  const up = from.clone().cross(across);
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * FILL;
  const target = new THREE.Vector3();
  const v = new THREE.Vector3();
  let distance = 0;
  // The first pass finds the distance, the next ones centre the outline and adjust the distance to match.
  for (let pass = 0; pass < 3; pass++) {
    let needed = 0, left = 0, right = 0, bottom = 0, top = 0;
    for (let i = 0; i < mesh.nVertices; i++) {
      v.fromArray(mesh.positions, i * 3).sub(center);
      v.set(v.x, v.z, -v.y).sub(target); // the group's rotation
      const x = v.dot(across), y = v.dot(up), z = v.dot(from);
      needed = Math.max(needed, z + Math.max(Math.abs(y), Math.abs(x) / aspect) / tan);
      if (!distance) continue;
      const scale = distance / (distance - z);
      left = Math.min(left, x * scale);
      right = Math.max(right, x * scale);
      bottom = Math.min(bottom, y * scale);
      top = Math.max(top, y * scale);
    }
    distance = needed;
    if (pass === 1) target.addScaledVector(across, (left + right) / 2).addScaledVector(up, (bottom + top) / 2);
  }
  return { distance, target };
}

/** Drag to turn. Each view starts just far enough away for the brain to fill the canvas. */
function Camera({ mesh, center, view }: { mesh: Mesh; center: THREE.Vector3; view: View }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const from = VIEWS[view.side];
  const { distance, target } = useMemo(() => fitCamera(mesh, center, from, aspect), [mesh, center, from, aspect]);

  const placed = useRef<{ view: View; distance: number; target: THREE.Vector3 } | null>(null);
  useEffect(() => {
    const before = placed.current;
    placed.current = { view, distance, target };
    if (before?.view === view) {
      // Only the space changed: keep the angle and zoom someone chose by hand.
      const offset = camera.position.clone().sub(before.target).multiplyScalar(distance / before.distance);
      camera.position.copy(target).add(offset);
    } else {
      camera.position.copy(target).addScaledVector(from, distance);
    }
    camera.lookAt(target);
    controls?.target.copy(target);
    controls?.update();
  }, [view, from, distance, target, camera, controls]);

  // The light travels with the camera, a little above it: whatever faces you shows the scale's own colour.
  const light = useRef<THREE.DirectionalLight | null>(null);
  useFrame(() => {
    if (!light.current) return;
    light.current.position.copy(camera.position);
    light.current.position.y += camera.position.length() * 0.5;
  });

  return (
    <>
      <directionalLight ref={light} intensity={FACING_LIGHT} />
      <OrbitControls makeDefault enableDamping={false} enablePan={false} minDistance={distance * 0.5} maxDistance={distance * 2} />
    </>
  );
}

export default function BrainViewer({ view, ...cortex }: Props) {
  const { mesh } = cortex;
  const center = useMemo(() => new THREE.Box3().setFromArray(mesh.positions).getCenter(new THREE.Vector3()), [mesh]);

  return (
    // `flat` turns tone mapping off: it would shift the colours away from the scale.
    <Canvas flat camera={{ position: [-600, 48, -18], fov: FOV, near: 1, far: 5000 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={AMBIENT_LIGHT} />
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group position={[-center.x, -center.y, -center.z]}>
          <CortexMesh {...cortex} />
        </group>
      </group>
      <Camera mesh={mesh} center={center} view={view} />
    </Canvas>
  );
}
