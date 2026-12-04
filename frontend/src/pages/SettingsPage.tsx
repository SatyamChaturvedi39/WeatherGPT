import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Plus, Check, LocateFixed, Search, X } from 'lucide-react';
import { usePlatformSettings } from '../hooks/useWeather';
import { api } from '../lib/api';
import { SavedLocation } from '../types';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { ErrorState } from '../components/ui/ErrorState';
import { PageHeader } from '../components/layout/PageHeader';
import { AlertNotificationsCard } from '../components/settings/AlertNotificationsCard';

interface SettingsPageProps {
  onUseMyLocation?: () => void;
  currentLocation?: { name: string; latitude: number; longitude: number };
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onUseMyLocation, currentLocation }) => {
  const { data: settings, updateSettings, isUpdating, isError, refetch } = usePlatformSettings();

  const [searchQuery, setSearchQuery] = useState('');
  const [cityResults, setCityResults] = useState<SavedLocation[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const [newCityName, setNewCityName] = useState('');
  const [newLat, setNewLat] = useState('');
  const [newLon, setNewLon] = useState('');
  const [newTimezone, setNewTimezone] = useState('UTC');
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setCityResults([]);
      setSearchingCity(false);
      return;
    }
    let cancelled = false;
    setSearchingCity(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.geocodeCity(q);
        if (!cancelled) setCityResults(res);
      } catch {
        if (!cancelled) setCityResults([]);
      } finally {
        if (!cancelled) setSearchingCity(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleSelectCity = async (loc: SavedLocation) => {
    if (!settings) return;
    const exists = settings.saved_locations.some(
      (s) => Math.abs(s.latitude - loc.latitude) < 0.05 && Math.abs(s.longitude - loc.longitude) < 0.05
    );
    if (!exists) {
      await updateSettings({
        saved_locations: [...settings.saved_locations, { ...loc, is_favorite: false }],
      });
      triggerSuccess();
    }
    setSearchQuery('');
    setCityResults([]);
    setShowDropdown(false);
  };

  const handleRemoveLocation = async (idx: number) => {
    if (!settings || settings.saved_locations.length <= 1) return;
    await updateSettings({
      saved_locations: settings.saved_locations.filter((_, i) => i !== idx),
    });
    triggerSuccess();
  };

  const handleUnitChange = async (type: 'temperature' | 'precipitation', value: string) => {
    if (!settings) return;
    await updateSettings({
      units: {
        ...settings.units,
        [type]: value,
      },
    });
    triggerSuccess();
  };

  const handleActivityChange = async (activity: string) => {
    if (!settings) return;
    await updateSettings({
      active_activity: activity,
    });
    triggerSuccess();
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCityName || !newLat || !newLon || !settings) return;

    const lat = parseFloat(newLat);
    const lon = parseFloat(newLon);
    if (isNaN(lat) || isNaN(lon)) return;

    const newLoc: SavedLocation = {
      name: newCityName.trim(),
      latitude: lat,
      longitude: lon,
      timezone: newTimezone,
      is_favorite: false,
    };

    await updateSettings({
      saved_locations: [...settings.saved_locations, newLoc],
    });

    setNewCityName('');
    setNewLat('');
    setNewLon('');
    setNewTimezone('UTC');
    triggerSuccess();
  };

  const triggerSuccess = () => {
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  };

  if (isError) {
    return <ErrorState message="Could not load platform settings." onRetry={refetch} />;
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Units & Saved Locations"
        title="Settings & Preferences"
        subtitle="Manage measurement units, outdoor activity profiles, and saved locations."
        actions={
          saveSuccess ? (
            <Badge variant="success" icon={<Check className="w-3 h-3 stroke-[2]" />}>
              Saved
            </Badge>
          ) : undefined
        }
      />

      {/* 1. Units of Measurement */}
      <Card
        title="Measurement Units"
        subtitle="Configure temperature and precipitation units across the platform."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-text-secondary block">Temperature</label>
            <SegmentedControl
              options={[
                { value: 'celsius', label: 'Celsius (°C)' },
                { value: 'fahrenheit', label: 'Fahrenheit (°F)' },
              ]}
              value={settings?.units.temperature || 'celsius'}
              onChange={(val) => handleUnitChange('temperature', val)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-text-secondary block">Precipitation</label>
            <SegmentedControl
              options={[
                { value: 'mm', label: 'Millimeters (mm)' },
                { value: 'inch', label: 'Inches (in)' },
              ]}
              value={settings?.units.precipitation || 'mm'}
              onChange={(val) => handleUnitChange('precipitation', val)}
            />
          </div>
        </div>
      </Card>

      {/* 2. Default Activity Risk Context */}
      <Card
        title="Outdoor Activity Profile"
        subtitle="The risk engine calibrates thermal, wind, and rain sensitivity thresholds based on your active activity."
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {settings?.available_activities.map((act) => {
            const isSelected = settings.active_activity === act;
            return (
              <button
                key={act}
                type="button"
                onClick={() => handleActivityChange(act)}
                className={`py-2 px-3 rounded-btn border text-xs font-medium capitalize text-left transition-colors ${
                  isSelected
                    ? 'bg-accent/10 border-accent text-accent font-semibold'
                    : 'bg-app-surface border-border-default text-text-secondary hover:text-text-primary hover:bg-app-subtle'
                }`}
              >
                {act.replace('_', ' ')}
              </button>
            );
          })}
        </div>
      </Card>

      <AlertNotificationsCard
        locations={[
          ...(currentLocation ? [currentLocation] : []),
          ...(settings?.saved_locations ?? []).map((l) => ({ name: l.name, latitude: l.latitude, longitude: l.longitude })),
        ]}
      />

      {/* 3. Monitored Saved Locations */}
      <Card
        className="relative z-20"
        title="Monitored Locations"
        subtitle="Manage locations available in your quick-access switcher."
        headerAction={
          onUseMyLocation ? (
            <button
              type="button"
              onClick={onUseMyLocation}
              className="flex items-center gap-1.5 text-2xs font-medium text-accent hover:text-accent-hover transition-colors"
            >
              <LocateFixed className="w-3 h-3" />
              Use my location
            </button>
          ) : undefined
        }
      >
        <div className="space-y-2 mb-4">
          {settings?.saved_locations.map((loc, idx) => (
            <div
              key={`${loc.name}-${idx}`}
              className="flex items-center justify-between p-2.5 rounded-btn bg-app-subtle border border-border-subtle text-xs"
            >
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-text-muted stroke-[1.75]" />
                <span className="font-medium text-text-primary">{loc.name}</span>
                <span className="text-2xs text-text-muted font-mono">
                  ({loc.latitude.toFixed(2)}°, {loc.longitude.toFixed(2)}°)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {loc.is_favorite && <Badge size="sm">Primary</Badge>}
                {!loc.is_favorite && (settings?.saved_locations.length ?? 0) > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveLocation(idx)}
                    disabled={isUpdating}
                    aria-label={`Remove ${loc.name}`}
                    className="p-1 text-text-muted hover:text-risk-high transition-colors rounded"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Add Location by City Search (with optional manual coords toggle) */}
        <div className="pt-3 border-t border-border-subtle space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="settings-city-search" className="text-xs font-medium text-text-secondary">
              Add Monitored Location
            </label>
            <button
              type="button"
              onClick={() => setManualMode((v) => !v)}
              className="text-2xs text-accent hover:underline"
            >
              {manualMode ? 'Search by city name' : 'Enter coordinates manually'}
            </button>
          </div>

          {!manualMode ? (
            <div ref={searchBoxRef} className="relative">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="settings-city-search"
                type="text"
                value={searchQuery}
                onFocus={() => setShowDropdown(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowDropdown(true);
                }}
                placeholder="Search any city (e.g. Chicago, Mumbai, Tokyo)..."
                className="w-full bg-app-surface border border-border-default rounded-btn pl-8 pr-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus-visible:outline-none"
              />
              {showDropdown && (searchQuery.trim().length >= 2 || searchingCity) && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-56 overflow-y-auto rounded-card border border-border-default bg-app-surface py-1 shadow-lg">
                  {searchingCity && (
                    <div className="px-3 py-2 text-2xs text-text-muted">Searching cities...</div>
                  )}
                  {!searchingCity && cityResults.length === 0 && (
                    <div className="px-3 py-2 text-2xs text-text-muted">No matching cities found.</div>
                  )}
                  {cityResults.map((c, idx) => (
                    <button
                      key={`${c.name}-${idx}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectCity(c);
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-app-subtle"
                    >
                      <span className="font-medium text-text-primary">{c.name}</span>
                      <span className="text-2xs text-text-muted font-mono">
                        {c.latitude.toFixed(2)}°, {c.longitude.toFixed(2)}°
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleAddLocation} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="City Name (e.g. Chicago)"
                  value={newCityName}
                  onChange={(e) => setNewCityName(e.target.value)}
                  className="bg-app-surface border border-border-default rounded-btn px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus-visible:outline-none"
                  required
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Latitude (e.g. 41.8781)"
                  value={newLat}
                  onChange={(e) => setNewLat(e.target.value)}
                  className="bg-app-surface border border-border-default rounded-btn px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus-visible:outline-none"
                  required
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Longitude (e.g. -87.6298)"
                  value={newLon}
                  onChange={(e) => setNewLon(e.target.value)}
                  className="bg-app-surface border border-border-default rounded-btn px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus-visible:outline-none"
                  required
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                disabled={isUpdating}
                icon={<Plus className="w-3.5 h-3.5 stroke-[2]" />}
              >
                Add Location
              </Button>
            </form>
          )}
        </div>
      </Card>
    </div>
  );
};
