import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Plane } from 'lucide-react';
import { api } from '../../lib/api';
import type { AirportInfo } from '../../types/extra';

interface FlightLocationInputProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  airports: AirportInfo[];
  onChange: (next: string) => void;
  onSelectValue?: (next: string) => void;
}

interface GeoPlaceOption {
  name: string;
  latitude: number;
  longitude: number;
}

type SuggestionItem =
  | { kind: 'hub'; key: string; displayValue: string; title: string; subtitle: string }
  | { kind: 'place'; key: string; displayValue: string; title: string; subtitle: string };

/** Searchable airport OR free-text place combobox (supports city names, regions, or IATA codes). */
export const FlightLocationInput: React.FC<FlightLocationInputProps> = ({
  id,
  label,
  value,
  placeholder,
  airports,
  onChange,
  onSelectValue,
}) => {
  const [open, setOpen] = useState(false);
  const [geoMatches, setGeoMatches] = useState<GeoPlaceOption[]>([]);
  const [searchingGeo, setSearchingGeo] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const hubMatches = useMemo<SuggestionItem[]>(() => {
    const q = value.trim().toLowerCase();
    const list = q
      ? airports.filter(
          (a) =>
            a.city.toLowerCase().includes(q) ||
            a.name.toLowerCase().includes(q) ||
            a.country.toLowerCase().includes(q) ||
            a.iata.toLowerCase().includes(q) ||
            `${a.city} (${a.iata})`.toLowerCase().includes(q),
        )
      : airports;

    return list.slice(0, 6).map((a) => ({
      kind: 'hub',
      key: `hub-${a.iata}`,
      displayValue: `${a.city} (${a.iata})`,
      title: `${a.city} (${a.iata})`,
      subtitle: `${a.name} · ${a.country}`,
    }));
  }, [airports, value]);

  useEffect(() => {
    const raw = value.trim();
    // Skip remote lookup if input is empty or already formatted as a curated hub "City (IATA)"
    if (!open || raw.length < 2 || /\([A-Za-z]{3}\)$/.test(raw)) {
      setGeoMatches([]);
      setSearchingGeo(false);
      return;
    }

    const q = raw.split(',')[0].trim();
    if (q.length < 2) return;

    let cancelled = false;
    setSearchingGeo(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.geocodeCity(q);
        if (!cancelled) setGeoMatches(res);
      } catch {
        if (!cancelled) setGeoMatches([]);
      } finally {
        if (!cancelled) setSearchingGeo(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, value]);

  const placeSuggestions = useMemo<SuggestionItem[]>(() => {
    const seenCities = new Set(hubMatches.map((h) => h.title.split(' (')[0].toLowerCase()));
    return geoMatches
      .filter((g) => !seenCities.has(g.name.split(',')[0].trim().toLowerCase()))
      .slice(0, 4)
      .map((g, idx) => ({
        kind: 'place',
        key: `geo-${g.latitude}-${g.longitude}-${idx}`,
        displayValue: g.name,
        title: g.name,
        subtitle: `City / region (${g.latitude.toFixed(1)}, ${g.longitude.toFixed(1)})`,
      }));
  }, [geoMatches, hubMatches]);

  const suggestions = [...hubMatches, ...placeSuggestions];

  const handlePick = (item: SuggestionItem) => {
    onChange(item.displayValue);
    setOpen(false);
    onSelectValue?.(item.displayValue);
  };

  return (
    <div ref={containerRef} className="relative space-y-1">
      <label htmlFor={id} className="block text-xs text-text-secondary">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type="text"
        autoComplete="off"
        className="w-full rounded-input border border-border-default bg-app-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none"
        value={value}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      />

      {open && (suggestions.length > 0 || searchingGeo) && (
        <div
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-64 overflow-y-auto rounded-card border border-border-default bg-app-surface py-1 shadow-lg"
        >
          {suggestions.map((s) => (
            <button
              key={s.key}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handlePick(s);
              }}
              className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs hover:bg-app-subtle focus:bg-app-subtle focus:outline-none"
            >
              {s.kind === 'hub' ? (
                <Plane className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              ) : (
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted" />
              )}
              <div className="min-w-0">
                <div className="truncate font-medium text-text-primary">{s.title}</div>
                <div className="truncate text-2xs text-text-muted">{s.subtitle}</div>
              </div>
            </button>
          ))}
          {searchingGeo && (
            <div className="px-3 py-1.5 text-2xs text-text-muted">Searching places worldwide...</div>
          )}
        </div>
      )}
    </div>
  );
};
