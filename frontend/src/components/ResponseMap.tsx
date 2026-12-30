"use client";

import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useMemo, useRef, useState } from "react";

import { type NetworkInfo, type Song, type SongDetail, type Timeline, formatSigned, formatTime } from "@/lib/api";
import { INFERNO, infernoCss, networkMeans, networkRows, sampleTimeline } from "@/lib/brain";
import { usePlaybackTime } from "@/lib/playback";

type Other = { detail: SongDetail; timeline: Timeline };

type Props = {
  song: Song;
  duration: number;
  audioRef: RefObject<HTMLAudioElement | null>;
  playing: boolean;
  onToggle: () => void;
  onSeek: (t: number) => void;
  networks: NetworkInfo[];
  netParcels: number[][];
  detail: SongDetail | null;
  timeline: Timeline | null;
  other: Other | null; // the second song, while comparing
  onStopComparing: () => void;
  range: [number, number]; // the brain's colour range
  active: number | null; // the network pointed at or pressed: the only one shown on the brain
  pinned: number | null;
  onPin: (j: number | null) => void;
  onPeek: (j: number | null) => void;
};

/** One network over the song, one pixel per second, stretched by CSS. */
function Strip({ values, range, className }: { values: Float32Array; range: [number, number]; className: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const [lo, hi] = range;
    const top = INFERNO.length / 3 - 1;
    const image = ctx.createImageData(values.length, 1);
    for (let i = 0; i < values.length; i++) {
      const k = Math.min(top, Math.max(0, Math.round(((values[i] - lo) / (hi - lo)) * top))) * 3;
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = Math.round(INFERNO[k + c] * 255);
      image.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }, [values, range]);
  return <canvas ref={ref} width={values.length} height={1} aria-hidden className={`left-0 w-full ${className}`} />;
}

/**
 * The seek bar: one row per brain network, time from left to right, coloured on the brain's own scale.
 * A network's numbers (average over the song, value right now) show while you point at it or press its
 * name, and for all networks while comparing. Screen readers always get them.
 */
export default function ResponseMap(props: Props) {
  const {
    song, duration, audioRef, playing, onToggle, onSeek, networks, netParcels, detail, timeline,
    other, onStopComparing, range, active, pinned, onPin, onPeek,
  } = props;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const time = usePlaybackTime(audioRef);
  const [hover, setHover] = useState<{ x: number; row: number | null } | null>(null);

  const rows = useMemo(() => (timeline ? networkRows(timeline, netParcels) : null), [timeline, netParcels]);
  const otherRows = useMemo(() => (other ? networkRows(other.timeline, netParcels) : null), [other, netParcels]);

  const now = useMemo(() => {
    if (!timeline) return null;
    const values = new Float32Array(timeline.P);
    sampleTimeline(timeline, time, values);
    return networkMeans(values, netParcels);
  }, [timeline, netParcels, time]);

  // The playhead moves every frame through a CSS variable, without re-rendering.
  useEffect(() => {
    let frame = 0;
    const move = () => {
      const x = Math.min(1, (audioRef.current?.currentTime ?? 0) / duration);
      rootRef.current?.style.setProperty("--x", x.toFixed(5));
      frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [audioRef, duration]);

  const covered = {
    left: `${(song.timeline_start_s / duration) * 100}%`,
    width: `${(Math.min(song.processed_duration_s, duration - song.timeline_start_s) / duration) * 100}%`,
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10, PageUp: 30, PageDown: -30 }[e.key];
    if (step === undefined) return; // Home and End already work
    e.preventDefault();
    onSeek((audioRef.current?.currentTime ?? 0) + step);
  };

  const onPointerMove = (e: PointerEvent<HTMLInputElement>) => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    const bands = [...(rootRef.current?.querySelectorAll(".band") ?? [])].map((b) => b.getBoundingClientRect());
    const row = bands.findIndex((b) => e.clientY >= b.top - 2 && e.clientY <= b.bottom + 2);
    setHover({ x: Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)), row: row < 0 ? null : row });
  };

  const hoverTime = hover ? hover.x * duration : 0;
  const hoverValue = hover?.row != null ? rows?.[hover.row][Math.floor(hoverTime - song.timeline_start_s)] : undefined;
  const shownRow = hover?.row ?? active;

  return (
    <div
      ref={rootRef}
      className="map"
      data-comparing={!!other}
      data-active={!!other || shownRow !== null}
      style={{ "--hover": hover?.x ?? 0 } as React.CSSProperties}
    >
      <div className="map-head">
        <div className="self-start">
          <button type="button" onClick={onToggle} aria-label={playing ? "Pause" : "Play"} title="Space bar"
            className="grid size-10 place-items-center rounded bg-ink text-ground hover:bg-white">
            <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
              {playing ? <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" /> : <path d="M4 1.8v12.4L14 8z" />}
            </svg>
          </button>
        </div>
        <div className="ruler relative h-5 self-end tabular-nums">
          {other && (
            <p className="absolute bottom-6 left-0 z-1 flex max-w-full gap-4 text-ink-2 max-md:bottom-15 max-md:left-14 max-md:max-w-[calc(100%-3.5rem)]">
              <span className="truncate">{song.title} above, {other.detail.title} below</span>
              <button type="button" onClick={onStopComparing} className="link shrink-0 text-ink">Stop comparing</button>
            </p>
          )}
          <span aria-hidden className="absolute top-0 -translate-x-1/2 font-semibold" style={{ left: "calc(var(--x, 0) * 100%)" }}>
            {formatTime(time)}
          </span>
          {hover && (
            <span aria-hidden style={{ left: "calc(var(--hover) * 100%)" }}
              className={`absolute top-0 whitespace-nowrap bg-ground px-2 ${hover.x > 0.85 ? "-translate-x-full" : hover.x < 0.1 ? "" : "-translate-x-1/2"}`}>
              {formatTime(hoverTime)}
              {hover.row !== null && (
                <span className="text-ink-2"> {networks[hover.row].name} {hoverValue === undefined ? "no prediction" : formatSigned(hoverValue, 2)}</span>
              )}
            </span>
          )}
        </div>
        <div className="map-values reveal self-end text-right text-ink-2" aria-hidden>
          <span className="col-start-1 -col-end-2">{other ? "Averages" : "Average"}</span>
          <span>Now</span>
        </div>
      </div>

      <div role="table" aria-label={`Predicted response of each brain network to ${song.title}`}>
        <div role="row" className="sr-only">
          <span role="columnheader">Network</span>
          <span role="columnheader">Average</span>
          {other && <span role="columnheader">Average of {other.detail.title}</span>}
          <span role="columnheader">Now</span>
        </div>
        {networks.map((n, j) => {
          const average = detail?.networks[n.id];
          return (
            <div key={n.id} className="map-row" role="row" data-active={shownRow === j}>
              <span role="rowheader" className="map-name min-w-0">
                <button
                  type="button"
                  onClick={() => onPin(pinned === j ? null : j)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && onPeek(j)}
                  onPointerLeave={() => onPeek(null)}
                  aria-pressed={pinned === j}
                  title={`${n.description} Press to keep only this network on the brain.`}
                  className={`block max-w-full truncate text-left ${pinned === j ? "font-semibold text-ink" : shownRow === j ? "text-ink" : "text-ink-2"}`}
                >
                  {n.name}
                </button>
              </span>
              <span className="band" aria-hidden>
                <span className="absolute inset-y-0" style={covered}>
                  {rows && <Strip values={rows[j]} range={range} className={otherRows ? "top-0 h-[calc(50%-0.5px)]" : "top-0 h-full"} />}
                  {otherRows && <Strip values={otherRows[j]} range={range} className="bottom-0 h-[calc(50%-0.5px)]" />}
                </span>
                {hover && <i className="ghost" />}
                <i className="playhead" />
              </span>
              <span className="map-values reveal text-right">
                <span role="cell">{average === undefined ? "" : formatSigned(average, 3)}</span>
                {other && <span role="cell" className="text-ink-2">{formatSigned(other.detail.networks[n.id] ?? 0, 3)}</span>}
                <span role="cell" className="flex items-center justify-end gap-1.5">
                  {now && (
                    <>
                      <span aria-hidden className="size-2" style={{ background: infernoCss(now[j], range[0], range[1]) }} />
                      {formatSigned(now[j], 2)}
                    </>
                  )}
                </span>
              </span>
            </div>
          );
        })}
      </div>

      <div className="map-seek">
        <input
          type="range"
          min={0}
          max={duration}
          step={0.1}
          value={Math.min(time, duration)}
          onChange={(e) => onSeek(Number(e.target.value))}
          onKeyDown={onKeyDown}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
          aria-label="Position in the song"
          aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
        />
      </div>
    </div>
  );
}
