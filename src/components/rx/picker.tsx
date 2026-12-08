"use client";
// Search box to choose (or add) a medicine or test. Opens under the row being corrected.
import { useEffect, useRef, useState } from "react";
import { addCatalogueItem } from "@/app/actions";
import type { Option } from "@/lib/rx/draft";

interface Props {
  kind: "drug" | "test";
  initialQuery: string;
  suggestions: Option[]; // matcher candidates for what was heard
  form?: string;
  onPick: (option: Option) => void;
  onClose: () => void;
}

export function Picker({ kind, initialQuery, suggestions, form, onPick, onClose }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Option[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.select(), []);

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/catalogue?kind=${kind}&q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => setResults(d.options ?? []))
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [kind, query]);

  const shown = dedupe(query.trim() === initialQuery.trim() ? [...suggestions, ...results] : results);
  const exactExists = shown.some((o) => o.name.toLowerCase() === query.trim().toLowerCase());

  async function addNew() {
    setAdding(true);
    setError(null);
    const res = await addCatalogueItem({ kind, name: query, form });
    setAdding(false);
    if ("error" in res) setError(res.error);
    else onPick(res);
  }

  return (
    <>
      <div className="fixed inset-0 z-10" onClick={onClose} />
      <div className="absolute top-full left-0 z-20 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-xl ring-1 ring-black/5">
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "Enter") {
              e.preventDefault();
              if (shown[0]) onPick(shown[0]);
            }
          }}
          placeholder={kind === "drug" ? "Search medicine" : "Search test"}
          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
        />
        <ul className="mt-1 max-h-56 overflow-auto">
          {shown.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => onPick(o)}
                className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-brand-soft"
              >
                {o.name}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="px-2 py-1.5 text-sm text-slate-500">No match in the list</li>}
        </ul>
        {query.trim().length >= 2 && !exactExists && (
          <button
            type="button"
            disabled={adding}
            onClick={addNew}
            className="mt-1 w-full rounded-md border border-dashed border-brand-line px-2 py-1.5 text-left text-sm text-brand hover:bg-brand-soft"
          >
            + Add “{query.trim()}” as a new {kind === "drug" ? "medicine" : "test"}
          </button>
        )}
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    </>
  );
}

function dedupe(options: Option[]): Option[] {
  const seen = new Set<string>();
  return options.filter((o) => !seen.has(o.id) && seen.add(o.id));
}
