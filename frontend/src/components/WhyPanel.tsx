"use client";

import { useEffect, useRef, useState } from "react";

import type { Explain } from "@/lib/api";

export type Explanation = { otherId: string; side: "feels" | "sounds"; loading: boolean; result?: Explain; error?: string };

type Props = { explanation: Explanation; title: string; otherTitle: string; onRetry: () => void; onClose: () => void };

const SHORT = 160; // characters: usually the first sentence

/** The opening sentence or two, and what comes after them. Decimals such as 0.49 don't end a sentence. */
function split(text: string): [string, string] {
  let end = 0;
  for (const m of text.matchAll(/[.!?]["”’]?\s+(?=["“‘A-Z])/g)) {
    end = m.index + m[0].length;
    if (end >= SHORT) break;
  }
  return end ? [text.slice(0, end).trim(), text.slice(end).trim()] : [text, ""];
}

/** Takes the place of the right-hand list while it is open, so the brain and the map stay in full view. */
export default function WhyPanel({ explanation, title, otherTitle, onRetry, onClose }: Props) {
  const { loading, result, error } = explanation;
  const [whole, setWhole] = useState(false);
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    // On small screens it opens below the list it was asked from.
    ref.current?.scrollIntoView({ block: window.matchMedia("(min-width: 68rem)").matches ? "nearest" : "start", behavior: "smooth" });
  }, []);
  const [short, rest] = result?.available ? split(result.text) : ["", ""];

  return (
    <article ref={ref} tabIndex={-1} aria-labelledby="why-title" className="flex min-h-0 min-w-0 flex-1 flex-col outline-none">
      <h2 id="why-title" className="font-serif text-title">Why they might match</h2>
      <p className="text-ink-2">{title} and {otherTitle}</p>
      <div className="-mr-3 mt-4 min-h-0 space-y-4 pr-3 desk:overflow-y-auto" aria-live="polite">
        {loading && <p className="text-body text-ink-2">Asking Gemini…</p>}
        {error && <p className="text-body">{error}</p>}
        {result && !result.available && <p className="text-body">{result.message}</p>}
        {result?.available && (
          <>
            <p className="text-body/[1.65rem] text-pretty">{short}{whole && ` ${rest}`}</p>
            <p className="text-ink-2">
              Interpretation, not a measurement.
              {whole && (
                <> Written by {result.model} from the computed network averages, catalog percentiles and similarity scores only.
                  Network roles are general associations from neuroscience, not what you personally feel.</>
              )}
            </p>
          </>
        )}
      </div>
      <p className="flex gap-5 pt-4">
        {rest && <button type="button" onClick={() => setWhole(!whole)} aria-expanded={whole} className="link">{whole ? "Read less" : "Read the rest"}</button>}
        {error && <button type="button" onClick={onRetry} className="link">Try again</button>}
        <button type="button" onClick={onClose} className="link">Close</button>
      </p>
    </article>
  );
}
