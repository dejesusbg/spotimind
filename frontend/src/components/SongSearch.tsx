"use client";

import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";

import { type Song, formatTime } from "@/lib/api";

type Props = { songs: Song[]; selectedId: string | null; onSelect: (id: string) => void };

/** Lower case without accents, so "quedate" finds "Quédate". */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Search box that opens the list of songs (ARIA combobox with a listbox). */
export default function SongSearch({ songs, selectedId, onSelect }: Props) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const found = useMemo(() => {
    const q = plain(query.trim());
    return q ? songs.filter((s) => plain(`${s.title} ${s.artist ?? ""}`).includes(q)) : songs;
  }, [songs, query]);

  // "/" jumps to the search box from anywhere on the page.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || el?.closest("dialog") || el === inputRef.current) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    if (open) return;
    setActive(Math.max(0, songs.findIndex((s) => s.id === selectedId)));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const choose = (id: string) => {
    onSelect(id);
    close();
    inputRef.current?.blur(); // so the space bar plays again
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      close();
      inputRef.current?.blur();
    } else if (e.key === "Enter") {
      if (open && found[active]) choose(found[active].id);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) show();
      else setActive((i) => Math.min(found.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1))));
    }
  };

  return (
    <div className="min-w-0 sm:relative">
      <svg className="pointer-events-none absolute ml-3 mt-3 text-ink-2" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <circle cx="7" cy="7" r="4.6" /><path d="m10.5 10.5 3.6 3.6" />
      </svg>
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && found[active] ? `${listId}-${active}` : undefined}
        aria-label="Search songs"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={show}
        onClick={show}
        onBlur={close}
        onKeyDown={onKeyDown}
        placeholder="Search songs"
        autoComplete="off"
        spellCheck={false}
        className="h-10 w-full rounded bg-transparent pl-9 pr-3 text-base text-ink placeholder:text-ink-2 hover:bg-raised focus:bg-raised focus:outline-none sm:w-44 sm:text-small"
      />
      {open && (
        <div className="absolute inset-x-0 z-20 mt-2 rounded bg-raised shadow-lg shadow-black/30 sm:inset-x-auto sm:right-0 sm:w-96">
          <ul ref={listRef} id={listId} role="listbox" aria-label="Songs" className="max-h-[min(28rem,65dvh)] overflow-y-auto py-2">
            {found.map((s, i) => (
              <li
                key={s.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={s.id === selectedId}
                onPointerDown={(e) => e.pointerType === "mouse" && e.preventDefault()} // keep focus in the input
                onPointerMove={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(s.id)}
                className={`flex cursor-pointer items-baseline gap-3 px-4 py-2 ${i === active ? "bg-line/70" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-body ${s.id === selectedId ? "font-semibold" : ""}`}>{s.title}</span>
                  <span className="block truncate text-ink-2">{s.artist ?? "Unknown artist"}</span>
                </span>
                <span className="tabular-nums text-ink-2">{formatTime(s.duration_s)}</span>
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="px-4 pb-4 text-ink-2">No songs match “{query}”.</p>}
          <p className="sr-only" role="status">{query ? `${found.length} songs found` : ""}</p>
        </div>
      )}
    </div>
  );
}
