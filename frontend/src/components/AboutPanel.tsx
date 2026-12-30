"use client";

import { type RefObject } from "react";

import { type Compare, type Meta, type Song, formatSigned, formatTime } from "@/lib/api";
import { infernoGradient } from "@/lib/brain";

type Props = { dialogRef: RefObject<HTMLDialogElement | null>; meta: Meta; song: Song | null; range: [number, number] | null; compare: Compare | null; shaded: boolean };

/** Everything needed to read the screen correctly, and what the predictions can't tell you. */
export default function AboutPanel({ dialogRef, meta, song, range, compare, shaded }: Props) {
  const close = () => dialogRef.current?.close();
  return (
    <dialog ref={dialogRef} className="about" aria-labelledby="about-title" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="min-h-full space-y-9 px-8 py-7 text-small/6 text-ink-2 [&_h3]:mb-1 [&_h3]:text-body [&_h3]:font-semibold [&_h3]:text-ink [&_p+p]:mt-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="about-title" className="font-serif text-title text-ink">About and limits</h2>
          <button type="button" onClick={close} className="link -mr-2 px-2 py-1 text-ink">Close</button>
        </div>

        <section>
          <h3>Honest limits</h3>
          <p>
            These are predictions for an <em>average</em> brain from Meta’s TRIBE v2, which was trained on fMRI recorded while
            people watched movies and listened to audiobooks, not music. Readings are about one per second and smeared by a few
            seconds, so trust the shape over seconds, not beats.
          </p>
          <p>
            In our checks, music raises auditory cortex but also visual areas, likely a habit learned from movies. Brain-space
            similarity is a proxy for “feels alike”, not a measure of anyone’s taste.
          </p>
          <p>TRIBE v2 is licensed CC BY-NC 4.0; Spotimind is a non-commercial portfolio demo.</p>
        </section>

        <section>
          <h3>Reading the screen</h3>
          {range && (
            <p className="flex items-center gap-2 pb-2 pt-1 tabular-nums text-ink">
              {formatSigned(range[0], 2)} <span aria-hidden className="h-2 w-40" style={{ background: infernoGradient("right") }} /> {formatSigned(range[1], 2)}
            </p>
          )}
          <p>
            The brain and the map under it share one colour scale, clipped to this song’s 2nd–98th percentile. Each row of the map is one
            brain network and each cell is one second. Grey parts have no prediction
            {song && `: this song’s brain timeline runs ${formatTime(song.timeline_start_s)}–${formatTime(song.timeline_start_s + song.processed_duration_s)}`}.
          </p>
          <p>
            A row is a plain average of the model’s prediction over that network’s regions (Schaefer-400 regions grouped into Yeo’s 7
            networks, plus auditory cortex on its own).
          </p>
          {shaded && (
            <p>The folds and their shading only show the brain’s shape. The data is one colour per region: 400 regions, nothing finer.</p>
          )}
        </section>

        <section>
          <h3>Getting around</h3>
          <p>
            Point at the map to read any second. Point at a network’s name to see only that network on the brain with its average and its value
            right now, or press it to keep it there. Drag the brain to turn it.
          </p>
          <p>
            Point at a song in the lists for its similarity, to compare it or to ask why it matches. Comparing puts its response under this
            song’s, stretched to the same length. On a touch screen, press the three dots.
          </p>
          <p>Keys: space plays and pauses, the left and right arrows jump 10 seconds, and / opens the search.</p>
        </section>

        <section>
          <h3>The two lists</h3>
          <p>
            “Feels alike” lists the most similar predicted brain-response patterns. “Sounds alike” lists the most similar raw sound features
            (Wav2Vec-BERT baseline). Low overlap means the brain view groups songs differently from the raw sound.
          </p>
          {compare && (
            <p>For this song, {compare.overlap.shared} of {compare.k} are in both lists (Jaccard {compare.overlap.jaccard.toFixed(2)}).</p>
          )}
        </section>

        <section>
          <h3>The {meta.networks.length} networks</h3>
          <dl className="space-y-2">
            {meta.networks.map((n) => (
              <div key={n.id}>
                <dt className="text-ink">{n.name}</dt>
                <dd>{n.description}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h3>This catalog</h3>
          <p>
            {meta.n_songs} songs · {meta.parcellation} on {meta.mesh_space} · first {meta.trim_start_s}s / last {meta.trim_end_s}s trimmed
            {meta.window_mode ? " · 90 s window" : ` · capped at ${meta.max_seconds / 60} min`}
          </p>
        </section>
      </div>
    </dialog>
  );
}
