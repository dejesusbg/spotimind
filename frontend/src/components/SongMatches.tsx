"use client";

import { useState } from "react";

import type { Neighbor } from "@/lib/api";

export type Side = "feels" | "sounds";

const LISTS: Record<Side, { title: string; about: string }> = {
  feels: { title: "Feels alike", about: "Most similar predicted brain response" },
  sounds: { title: "Sounds alike", about: "Most similar raw audio" },
};
const FEW = 5;

type Props = {
  side: Side;
  items: Neighbor[] | null; // null while loading
  shared: Set<string>; // songs that are in both lists
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  onSelect: (id: string) => void;
  compareId: string | null;
  onCompare: (id: string | null) => void;
  explainAvailable: boolean;
  explainingId: string | null;
  onExplain: (id: string, side: Side) => void;
};

/** One of the two lists beside the brain. The right one is mirrored on wide screens, so the page stays balanced. */
export default function SongMatches(props: Props) {
  const { side, items, shared, expanded, onExpand, onSelect, compareId, onCompare, explainAvailable, explainingId, onExplain } = props;
  const [openId, setOpenId] = useState<string | null>(null); // touch screens: the song whose details are open
  const { title, about } = LISTS[side];
  const mirrored = side === "sounds";
  return (
    <section aria-label={title} data-expanded={expanded} data-mirrored={mirrored} className={`matches flex min-h-0 min-w-0 flex-1 flex-col ${mirrored ? "sm:text-right" : ""}`}>
      <h2 className="font-serif text-title">{title}</h2>
      <p className="about-list reveal text-ink-2">{about}</p>
      <ol className={`-mx-3 min-h-0 ${expanded ? "" : "mt-2"} ${expanded ? "desk:overflow-y-auto" : ""}`}>
        {items?.slice(0, expanded ? undefined : FEW).map((n) => {
          const comparing = compareId === n.id;
          const active = comparing || explainingId === n.id || openId === n.id;
          return (
            <li key={n.id} data-active={active}
              className={`match relative flex items-center rounded-md px-3 py-2 hover:bg-raised ${active ? "bg-raised" : ""} ${mirrored ? "sm:flex-row-reverse" : ""}`}>
              <button type="button" onClick={() => onSelect(n.id)} title={`Open ${n.title}`} className={`match-open min-w-0 flex-1 ${mirrored ? "text-left sm:text-right" : "text-left"}`}>
                <span className="block truncate text-body">{n.title}</span>
                <span className="block truncate text-ink-2">
                  {shared.has(n.id) && <span aria-hidden className="match-both">In both · </span>}
                  {n.artist ?? "Unknown artist"}
                </span>
              </button>
              <button type="button" onClick={() => setOpenId(openId === n.id ? null : n.id)} aria-expanded={openId === n.id}
                aria-label={`More about ${n.title}`} className="match-more -my-2 -mr-3 size-11 shrink-0 place-items-center text-ink-2">
                <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M2 7h2v2H2zM7 7h2v2H7zM12 7h2v2h-2z" /></svg>
              </button>
              <span className={`match-actions reveal absolute inset-y-0 flex flex-col items-end justify-center gap-0.5 ${mirrored ? "max-sm:right-3 sm:left-3 sm:items-start" : "right-3"}`}>
                <span className="flex gap-4">
                <button type="button" onClick={() => onCompare(comparing ? null : n.id)} aria-pressed={comparing} title="Show both songs’ responses together" className="link">
                  Compare<span className="sr-only"> with {n.title}</span>
                </button>
                <button type="button" onClick={() => onExplain(n.id, side)} disabled={!explainAvailable} data-why={`${side}:${n.id}`} aria-pressed={explainingId === n.id}
                  title={explainAvailable ? "Why might these match?" : "Add GEMINI_API_KEY to backend/.env to enable"} className={explainAvailable ? "link" : "text-ink-2"}>
                  Why?<span className="sr-only"> {n.title}</span>
                </button>
                </span>
                <span className="tabular-nums text-ink-2" title="Similarity, from −1 to 1">
                  <span className="sr-only">Similarity </span>{n.score.toFixed(2).replace("-", "−")}{shared.has(n.id) && <span className="match-shared"> · in both</span>}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      {items && items.length > FEW && (
        <p className="pb-2 pt-1.5">
          <button type="button" onClick={() => onExpand(!expanded)} aria-expanded={expanded} className="text-ink-2 hover:text-ink">
            {expanded ? "Show fewer" : `Show all ${items.length}`}
          </button>
        </p>
      )}
    </section>
  );
}
