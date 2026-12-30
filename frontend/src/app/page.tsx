"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import AboutPanel from "@/components/AboutPanel";
import type { View, ViewPreset } from "@/components/BrainViewer";
import ResponseMap from "@/components/ResponseMap";
import SongMatches, { type Side } from "@/components/SongMatches";
import SongSearch from "@/components/SongSearch";
import WhyPanel, { type Explanation } from "@/components/WhyPanel";
import {
  type Compare, type Mesh, type Meta, type NetworksDoc, type Song, type SongDetail, type Timeline,
  API_BASE, api, formatSigned,
} from "@/lib/api";
import { infernoGradient, displayRange } from "@/lib/brain";

const BrainViewer = dynamic(() => import("@/components/BrainViewer"), { ssr: false });

const VIEWS: ViewPreset[] = ["left", "right", "top", "back"];
const NO_SONGS = new Set<string>();

type Loaded = { id: string; detail: SongDetail; timeline: Timeline; compare: Compare };
type Other = { id: string; detail: SongDetail; timeline: Timeline };

const Wordmark = () => <Image src="/wordmark.svg" alt="Spotimind" width={2973} height={780} loading="eager" className="h-9 w-auto shrink-0" />;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function Home() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [networks, setNetworks] = useState<NetworksDoc | null>(null);
  const [mesh, setMesh] = useState<Mesh | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [meshError, setMeshError] = useState<string | null>(null); // apart, so loading a song doesn't clear it

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [loadedOther, setLoadedOther] = useState<Other | null>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);

  const [view, setView] = useState<View>({ side: "left", turn: 0 });
  const [pinned, setPinned] = useState<number | null>(null);
  const [peeked, setPeeked] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mapRef = useRef<HTMLElement | null>(null);
  const aboutRef = useRef<HTMLDialogElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [audioDuration, setAudioDuration] = useState<number | null>(null);
  const explainRequest = useRef(0);

  useEffect(() => {
    Promise.all([api.meta(), api.songs(), api.networks()])
      .then(([m, s, n]) => {
        setMeta(m);
        setSongs(s);
        setNetworks(n);
        if (s.length) setSelectedId(s[0].id);
      })
      .catch((e) => setError(`Could not reach the backend at ${API_BASE}: ${message(e)}`));
    api.mesh().then(setMesh).catch((e) => setMeshError(`The brain failed to load: ${message(e)}`));
  }, []);

  const select = useCallback((id: string) => {
    if (id === selectedId) return;
    setSelectedId(id);
    setCompareId(null);
    setExplanation(null);
    setPlaying(false); // the audio element is replaced along with the song
    setAudioDuration(null);
    explainRequest.current++;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    Promise.all([api.song(selectedId), api.timeline(selectedId), api.compare(selectedId, 10)])
      .then(([detail, timeline, compare]) => {
        if (cancelled) return;
        setLoaded({ id: selectedId, detail, timeline, compare });
        setError(null);
      })
      .catch((e) => !cancelled && setError(message(e)));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    if (!compareId) return;
    let cancelled = false;
    Promise.all([api.song(compareId), api.timeline(compareId)])
      .then(([detail, timeline]) => !cancelled && setLoadedOther({ id: compareId, detail, timeline }))
      .catch((e) => !cancelled && setError(message(e)));
    return () => {
      cancelled = true;
    };
  }, [compareId]);

  const song = songs.find((s) => s.id === selectedId) ?? null;
  // Ignore data that belongs to the previous song while the new one loads.
  const current = loaded && loaded.id === selectedId ? loaded : null;
  const other = loadedOther && loadedOther.id === compareId ? loadedOther : null;
  const duration = audioDuration ?? song?.duration_s ?? 1;

  const timeline = current?.timeline ?? null;
  const range = useMemo<[number, number]>(() => (timeline ? displayRange(timeline) : [0, 1]), [timeline]);
  const netParcels = useMemo(() => networks?.networks.map((n) => n.parcels) ?? [], [networks]);
  const shared = useMemo(() => (current ? new Set(current.compare.overlap.shared_ids) : NO_SONGS), [current]);
  const focus = peeked ?? pinned;

  const toggle = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch((e) => setError(`Could not play this song: ${message(e)}`));
    else el.pause();
  }, []);
  const seek = useCallback((t: number) => {
    if (audioRef.current) audioRef.current.currentTime = Math.min(duration, Math.max(0, t));
  }, [duration]);
  const closeExplanation = useCallback(() => {
    explainRequest.current++;
    if (!explanation) return;
    const { side, otherId } = explanation;
    setExplanation(null);
    // Back to the button it was opened from, once its list is on the page again.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-why="${CSS.escape(`${side}:${otherId}`)}"]`)?.focus());
  }, [explanation]);

  // Space plays and pauses, the left and right arrows jump 10 s and Escape closes the explanation,
  // except where a key already means something else.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || el?.closest("dialog, input:not([type=range])")) return;
      if (e.key === "Escape") closeExplanation();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") seek((audioRef.current?.currentTime ?? 0) + (e.key === "ArrowLeft" ? -10 : 10));
      else if (e.code === "Space" && !el?.closest("button")) {
        e.preventDefault();
        if (!e.repeat) toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, seek, closeExplanation]);

  const compareWith = (id: string | null) => {
    setCompareId(id);
    // On a phone the lists are far below the map, which is where the comparison shows.
    if (id) mapRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const explain = async (otherId: string, side: Side) => {
    if (!selectedId) return;
    const request = ++explainRequest.current;
    const finish = (e: Partial<Explanation>) => {
      if (request === explainRequest.current) setExplanation({ otherId, side, loading: false, ...e });
    };
    setExplanation({ otherId, side, loading: true });
    try {
      finish({ result: await api.explain(selectedId, otherId) });
    } catch (e) {
      finish({ error: message(e) });
    }
  };

  if (error && !meta) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center p-6 text-body text-ink-2">
        <div><Wordmark /></div>
        <h1 className="mt-10 font-serif text-title text-ink">Backend unavailable</h1>
        <p className="mt-2">{error}</p>
        <p className="mt-4">Start it from the spotimind folder, then reload this page:</p>
        <pre className="mt-2 overflow-x-auto rounded bg-raised p-3 text-small text-ink">cd backend && uv run uvicorn app.main:app --port 8000</pre>
      </main>
    );
  }

  const lists = {
    shared, expanded, onExpand: setExpanded, onSelect: select, compareId, onCompare: compareWith,
    explainAvailable: !!meta?.explain_available, explainingId: explanation?.otherId ?? null, 
    onExplain: (id: string, side: Side) => (explanation?.otherId === id ? closeExplanation() : explain(id, side)),
  };
  const explained = explanation && current?.compare[explanation.side === "feels" ? "brain" : "audio"].find((n) => n.id === explanation.otherId);
  const overlap = current?.compare.overlap.shared ?? 0;

  return (
    <div className="mx-auto flex max-w-[120rem] flex-col px-5 pb-10 desk:h-dvh desk:min-h-[43rem] desk:px-10 desk:pb-8">
      <header className="relative grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 pt-3 desk:h-20 desk:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] desk:pt-0">
        <div className="flex items-center gap-4">
          <Wordmark />
          {meta?.mock && <span className="shrink-0 rounded-sm bg-hot px-2 py-0.5 font-semibold text-ground">Mock data</span>}
        </div>
        <div className="max-w-[44vw] text-center max-desk:order-3 max-desk:col-span-2 max-desk:max-w-none max-desk:pt-6">
          {song && (
            <h1 className="text-balance text-ink-2">
              <span className="mr-2 font-serif text-title text-ink">{song.title}</span> {song.artist ?? "Unknown artist"}
            </h1>
          )}
          {expanded && current && (
            <p className="inset-x-0 text-ink-2 desk:absolute desk:top-[3.75rem]">{overlap} of {current.compare.k} songs {overlap === 1 ? "is" : "are"} in both lists</p>
          )}
          {(error ?? meshError) && <p role="alert" className="text-hot">{error ?? meshError}</p>}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-6">
          <SongSearch songs={songs} selectedId={selectedId} onSelect={select} />
          <button type="button" onClick={() => aboutRef.current?.showModal()} title="About and limits" className="shrink-0 py-2 text-ink-2 hover:text-ink">About</button>
        </div>
      </header>

      <main className={`grid min-h-0 flex-1 gap-x-10 gap-y-10 sm:grid-cols-2 desk:grid-rows-[minmax(0,1fr)_auto] desk:gap-y-0 ${explanation
        ? "desk:grid-cols-[clamp(16rem,22vw,24rem)_minmax(0,1fr)_clamp(20rem,27vw,28rem)]"
        : "desk:grid-cols-[clamp(16rem,22vw,24rem)_minmax(0,1fr)_clamp(16rem,22vw,24rem)]"}`}>
        {/* The brain may reach a little into the empty top of the map's first line. */}
        <section aria-label="Brain" className="brain-area relative flex min-h-0 min-w-0 flex-col sm:col-span-2 desk:col-span-1 desk:col-start-2 desk:row-start-1 desk:-mb-7">
          <div
            role="img"
            aria-label="3D brain coloured by predicted response at this moment. Drag to turn it."
            className="brain h-[min(72vw,26rem)] min-h-0 cursor-grab active:cursor-grabbing desk:h-auto desk:flex-1"
          >
            {mesh && (
              <BrainViewer mesh={mesh} timeline={timeline} range={range} audioRef={audioRef} view={view}
                focus={focus === null ? null : (netParcels[focus] ?? null)} />
            )}
          </div>
          <div className="brain-tools flex items-end justify-center text-ink-2 desk:pointer-events-none desk:absolute desk:-inset-x-8 desk:bottom-10 desk:justify-between">
            <div role="group" aria-label="Side of the brain" className="sides reveal pointer-events-auto flex desk:flex-col desk:items-start">
              {VIEWS.map((v) => (
                <button key={v} type="button" onClick={() => setView({ side: v, turn: view.turn + 1 })} aria-pressed={view.side === v}
                  className={`px-2 py-1.5 capitalize desk:px-0 desk:py-0.5 hover:text-ink ${view.side === v ? "text-ink" : ""}`}>
                  {v}
                </button>
              ))}
            </div>
            <div className="reveal hidden flex-col items-end gap-1 tabular-nums desk:flex" title="Predicted response. Colours are clipped to this song’s 2nd–98th percentile">
              <span>{timeline ? formatSigned(range[1], 2) : ""}</span>
              <span aria-hidden className="h-14 w-2" style={{ background: infernoGradient("top") }} />
              <span>{timeline ? formatSigned(range[0], 2) : ""}</span>
            </div>
          </div>
        </section>

        <section ref={mapRef} aria-label="Response over the song" className="relative min-w-0 sm:col-span-2 desk:col-span-3 desk:row-start-2">
          {song && meta && (
            <ResponseMap song={song} duration={duration} audioRef={audioRef} playing={playing} onToggle={toggle} onSeek={seek}
              networks={meta.networks} netParcels={netParcels} detail={current?.detail ?? null} timeline={timeline}
              other={other} onStopComparing={() => setCompareId(null)} range={range}
              active={focus} pinned={pinned} onPin={setPinned} onPeek={setPeeked} />
          )}
        </section>

        <div className="flex min-h-0 min-w-0 flex-col desk:col-start-1 desk:row-start-1 desk:pt-4">
          <SongMatches key={selectedId} side="feels" items={current?.compare.brain ?? null} {...lists} />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col desk:col-start-3 desk:row-start-1 desk:pt-4">
          {explanation && explained && song ? (
            <WhyPanel key={explanation.otherId} explanation={explanation} title={song.title} otherTitle={explained.title}
              onRetry={() => explain(explanation.otherId, explanation.side)} onClose={closeExplanation} />
          ) : (
            <SongMatches key={selectedId} side="sounds" items={current?.compare.audio ?? null} {...lists} />
          )}
        </div>
      </main>

      {/* The 3D view, the map and the clock all read this element's currentTime. */}
      {song && (
        <audio key={song.id} ref={audioRef} src={api.audioUrl(song.id)} preload="metadata"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setAudioDuration(e.currentTarget.duration)} />
      )}
      {meta && <AboutPanel dialogRef={aboutRef} meta={meta} song={song} range={timeline ? range : null} compare={current?.compare ?? null} shaded={!!mesh?.shade} />}
    </div>
  );
}
