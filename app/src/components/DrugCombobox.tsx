import { useEffect, useId, useRef, useState } from "react";
import { Search, Check, Loader2 } from "lucide-react";
import { searchDrugs } from "../lib/api";
import { useI18n } from "../lib/i18n";

interface DrugComboboxProps {
  selected: string | null;
  onSelect: (brandName: string) => void;
}

/** Searchable combobox backed by the drug dictionary — for unreadable (red) meds. */
export function DrugCombobox({ selected, onSelect }: DrugComboboxProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ brand_name: string; strengths: string | null }[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const listId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (query.trim().length === 0) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      searchDrugs(query.trim())
        .then((r) => {
          if (!cancelled) {
            setResults(r);
            setOpen(true);
          }
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1.5 block text-sm font-bold text-muted-foreground">
        {t("combo.label")}
        <div className="relative mt-1.5">
          <Search
            className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            placeholder={t("combo.placeholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => query.trim() && setOpen(true)}
            className="min-h-[48px] w-full rounded-2xl border border-border bg-card py-3 pe-10 ps-12 text-base font-semibold text-foreground placeholder:font-normal"
          />
          {searching && (
            <Loader2
              className="absolute end-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-muted-foreground"
              aria-hidden
            />
          )}
        </div>
      </label>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-2xl border border-border bg-card py-1 shadow-lg"
        >
          {results.length === 0 && !searching ? (
            <li className="px-4 py-3 text-base text-muted-foreground">{t("combo.noMatches")}</li>
          ) : (
            results.map((r) => (
              <li key={r.brand_name} role="option" aria-selected={r.brand_name === selected}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(r.brand_name);
                    setQuery(r.brand_name);
                    setOpen(false);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-between px-4 py-2 text-start text-base font-semibold hover:bg-primary-soft"
                >
                  <span>
                    {r.brand_name}
                    {r.strengths && (
                      <span className="ms-2 text-sm font-normal text-muted-foreground">
                        {r.strengths}
                      </span>
                    )}
                  </span>
                  {r.brand_name === selected && (
                    <Check className="h-5 w-5 text-primary-strong" aria-hidden />
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}

      {selected && (
        <p className="mt-2 flex items-center gap-1.5 text-base font-bold text-primary-strong">
          <Check className="h-5 w-5 shrink-0" aria-hidden />
          {t("combo.selected", { name: selected })}
        </p>
      )}
    </div>
  );
}
