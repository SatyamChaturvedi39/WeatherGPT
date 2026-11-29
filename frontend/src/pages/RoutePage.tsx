import React, { useState } from 'react';
import { Navigation, MapPin, Flag, Umbrella, Timer, ShieldCheck, Route as RouteIcon, AlertTriangle, Loader2, ArrowLeftRight } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Card } from '../components/ui/Card';
import { StatTile } from '../components/ui/StatTile';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/ErrorState';
import { EmptyState } from '../components/ui/EmptyState';
import { useRouteForecast } from '../hooks/useWeather';
import { scoreVariant } from '../lib/severity';
import { iconForCode } from '../landing/weatherTheme';
import { BestDepartureCard } from '../components/route/BestDepartureCard';
import { RouteMap } from '../components/route/RouteMap';
import {
  formatPrecipitation,
  formatTemperature,
  formatWindSpeed,
  windSymbol,
  type PrecipUnit,
  type TempUnit,
} from '../lib/formatters';

const MODES = [
  { value: 'two_wheeler', label: '🛵 Two-wheeler' },
  { value: 'auto_cab', label: '🛺 Auto / Cab' },
  { value: 'four_wheeler', label: '🚗 Car' },
  { value: 'pedestrian', label: '🚶 Walking' },
];

const EXAMPLES: Array<[string, string]> = [
  ['Vimanapura', 'Koramangala'],
  ['Koramangala', 'Nandi Hills'],
  ['Whitefield', 'MG Road'],
  ['Electronic City', 'Hebbal'],
];

const fmtDuration = (mins: number): { value: string; unit: string } => {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return { value: m ? `${h}h ${m}m` : `${h}h`, unit: '' };
  }
  return { value: String(mins), unit: 'min' };
};

const inputCls =
  'w-full rounded-input border border-border-default bg-app-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none';

interface RoutePageProps {
  temperatureUnit?: TempUnit;
  precipitationUnit?: PrecipUnit;
}

export const RoutePage: React.FC<RoutePageProps> = ({
  temperatureUnit = 'celsius',
  precipitationUnit = 'mm',
}) => {
  const [origin, setOrigin] = useState('Vimanapura');
  const [destination, setDestination] = useState('Koramangala');
  const [mode, setMode] = useState('two_wheeler');
  const [submitted, setSubmitted] = useState<{ o: string; d: string; m: string }>({
    o: 'Vimanapura',
    d: 'Koramangala',
    m: 'two_wheeler',
  });

  const { data, isFetching, isError, error, refetch } = useRouteForecast(
    submitted.o,
    submitted.d,
    submitted.m,
    true
  );

  const run = (o = origin, d = destination) => setSubmitted({ o, d, m: mode });
  const physics = data?.contact_physics;
  const maxStop = physics ? Math.max(physics.dry_stopping_distance_m, physics.wet_stopping_distance_m) : 1;
  const isPedestrian = (data?.transit_mode ?? '').toLowerCase().includes('pedestrian') || (data?.transit_mode ?? '').toLowerCase().includes('walking');
  const carLengths = (meters: number) => {
    const cars = Math.round((meters / 4.5) * 2) / 2;
    return `~${Number.isInteger(cars) ? cars : cars.toFixed(1)} car lengths`;
  };
  const brakingSpeedLabel = physics
    ? temperatureUnit === 'fahrenheit'
      ? `${Math.round(physics.assumed_speed_kmh * 0.621371)} ${windSymbol(temperatureUnit)}`
      : `${physics.assumed_speed_kmh} ${windSymbol(temperatureUnit)}`
    : '';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Transit Safety · Corridor Shield"
        title="Route Rain Shield"
        subtitle="Weather along your commute corridor, interactive OpenStreetMap route geometry, and wet-road braking physics."
      />

      <Card>
        <form
          className="grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_auto] md:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <label className="space-y-1">
            <span className="flex items-center gap-1 text-xs text-text-secondary"><MapPin className="h-3 w-3" /> From</span>
            <input className={inputCls} value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="e.g. Indiranagar" />
          </label>
          <button
            type="button"
            onClick={() => {
              setOrigin(destination);
              setDestination(origin);
              run(destination, origin);
            }}
            title="Swap origin and destination"
            aria-label="Swap origin and destination"
            className="mb-0.5 flex h-9 w-9 items-center justify-center rounded-btn border border-border-default bg-app-subtle text-text-secondary hover:text-text-primary"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
          <label className="space-y-1">
            <span className="flex items-center gap-1 text-xs text-text-secondary"><Flag className="h-3 w-3" /> To</span>
            <input className={inputCls} value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="e.g. Koramangala" />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-text-secondary">Mode</span>
            <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODES.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={isFetching}>
            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
            Check route
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-2xs text-text-muted">
          Try:
          {EXAMPLES.map(([o, d]) => (
            <button
              key={o}
              type="button"
              className="rounded-full border border-border-subtle bg-app-subtle px-2.5 py-1 text-text-secondary hover:text-text-primary"
              onClick={() => {
                setOrigin(o);
                setDestination(d);
                run(o, d);
              }}
            >
              {o} → {d}
            </button>
          ))}
        </div>
      </Card>

      {!submitted && (
        <EmptyState
          icon={<RouteIcon className="h-6 w-6" />}
          title="Plan a commute"
          description="Enter two places to sample the weather at waypoints along the way."
        />
      )}

      {isFetching && !data && (
        <Card>
          <div className="flex items-center gap-3 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Sampling weather along the corridor — this takes a few seconds…
          </div>
        </Card>
      )}

      {isError && <ErrorState message={(error as Error)?.message || 'Could not analyse this route.'} onRetry={() => refetch()} />}

      {data && (
        <>
          <div className={`rounded-card border p-4 text-sm ${data.raincoat_needed ? 'border-risk-moderate-border bg-risk-moderate-bg text-risk-moderate' : 'border-risk-low-border bg-risk-low-bg text-risk-low'}`}>
            <div className="flex items-start gap-2">
              <Umbrella className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">{data.raincoat_advisory}</div>
                <div className="mt-1 text-xs opacity-80">{data.mode_guidance}</div>
              </div>
            </div>
          </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile
          label="Road corridor distance"
          value={data.total_distance_km.toFixed(1)}
          unit="km"
          trendText={`${data.transit_type} · ${data.route_source === 'osrm_road_network' ? 'OpenStreetMap OSRM' : 'circuity-adjusted'}`}
          icon={<RouteIcon className="h-4 w-4" />}
        />
        <StatTile
          label="Est. travel time"
          value={fmtDuration(data.estimated_drive_mins).value}
          unit={fmtDuration(data.estimated_drive_mins).unit}
          trendText={`${data.estimated_drive_mins} mins total · ${data.transit_mode}`}
          icon={<Timer className="h-4 w-4" />}
        />
        <StatTile label="Safety score" value={data.safety_score} unit="/100" trendText={data.safety_status} icon={<ShieldCheck className="h-4 w-4" />} />
        <StatTile
          label={isPedestrian ? 'Rain gear status' : 'Rain braking penalty'}
          value={isPedestrian ? (data.raincoat_needed ? 'Wet' : 'Dry') : `+${data.stopping_distance_penalty_pct.toFixed(0)}`}
          unit={isPedestrian ? '' : '%'}
          trendText={isPedestrian ? 'walking conditions now' : 'extra stopping distance if wet'}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
      </div>

      <RouteMap data={data} temperatureUnit={temperatureUnit} precipitationUnit={precipitationUnit} />

      <BestDepartureCard origin={submitted.o} destination={submitted.d} mode={submitted.m} precipitationUnit={precipitationUnit} />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7" title="Corridor waypoints" subtitle={`${data.origin} → ${data.destination}`}>
          <ol className="relative ml-3 border-l border-border-default">
            {data.waypoints.map((w, i) => {
              const Icon = iconForCode(w.weather_code);
              const last = i === data.waypoints.length - 1;
              const wpTemp = formatTemperature(w.temperature, temperatureUnit);
              const wpPrecip = formatPrecipitation(w.precipitation, precipitationUnit);
              const wpWind = formatWindSpeed(w.wind_speed, temperatureUnit);
              return (
                <li key={w.step} className="relative pb-5 pl-6 last:pb-0">
                  <span className={`absolute -left-[9px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-app-surface ${i === 0 || last ? 'bg-accent' : w.hazard ? 'bg-risk-high' : 'bg-border-default'}`} />
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-text-primary">{w.name}</div>
                      <div className="text-2xs text-text-muted tabular-nums">
                        {w.distance_km.toFixed(1)} km · ETA +{w.eta_mins >= 60 ? `${Math.floor(w.eta_mins / 60)}h ${w.eta_mins % 60}m` : `${w.eta_mins} min`}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-text-secondary tabular-nums">
                      <Icon className="h-4 w-4 text-accent" />
                      <span>{w.temperature == null ? '—' : `${wpTemp.value}°`}</span>
                      <span>{w.precipitation == null ? '—' : `${wpPrecip.value} ${wpPrecip.unit}`}</span>
                      <span>{w.wind_speed == null ? '—' : `${wpWind.value} ${wpWind.unit}`}</span>
                    </div>
                  </div>
                  {w.hazard && (
                    <Badge variant="risk-high" size="sm" className="mt-1.5">{w.hazard}</Badge>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>

        <div className="space-y-6 lg:col-span-5">
          {physics && !isPedestrian && (
            <Card title="Emergency braking distance" subtitle={`If you brake suddenly at ${brakingSpeedLabel}`}>
                  {[
                    {
                      label: 'Dry road',
                      desc: 'Normal grip',
                      v: physics.dry_stopping_distance_m,
                      cls: 'bg-emerald-500',
                    },
                    {
                      label: 'Wet road',
                      desc: 'Slippery tarmac',
                      v: physics.wet_stopping_distance_m,
                      cls: 'bg-sky-500',
                    },
                  ].map((r) => (
                    <div key={r.label} className="mb-4 last:mb-0">
                      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-text-secondary">
                          <strong className="font-medium text-text-primary">{r.label}</strong>{' '}
                          <span className="text-text-muted">({r.desc})</span>
                        </span>
                        <span className="font-semibold tabular-nums text-text-primary">
                          {r.v.toFixed(1)} m <span className="font-normal text-text-muted">({carLengths(r.v)})</span>
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-app-subtle">
                        <div className={`h-full rounded-full ${r.cls} transition-all duration-700`} style={{ width: `${(r.v / maxStop) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                  <div className="mt-4 rounded-btn bg-app-subtle p-3 text-xs leading-relaxed text-text-secondary">
                    <div className="font-medium text-text-primary">
                      +{(physics.wet_stopping_distance_m - physics.dry_stopping_distance_m).toFixed(1)} m longer to stop on wet roads (+{Math.round(physics.increase_percentage)}%)
                    </div>
                    <p className="mt-1">
                      Leave roughly double the following gap and brake earlier before turns or painted road lines.
                      You travel ~{physics.reaction_distance_m.toFixed(0)} m just reacting (~{physics.reaction_time_seconds.toFixed(1)} s), then need {physics.dry_braking_distance_m.toFixed(1)} m to brake on dry road vs {physics.wet_braking_distance_m.toFixed(1)} m on wet road.
                    </p>
                  </div>
                  <details className="mt-3 text-2xs text-text-muted">
                    <summary className="cursor-pointer select-none font-medium text-text-secondary hover:text-text-primary">
                      Technical assumptions (AASHTO friction model)
                    </summary>
                    <p className="mt-1.5 leading-relaxed">
                      Dry friction μ = {physics.friction_dry} · Wet friction μ = {physics.friction_wet} · Reaction time {physics.reaction_time_seconds} s at {physics.assumed_speed_kmh} km/h. {physics.disclaimer}
                    </p>
                  </details>
                </Card>
              )}

              <Card title="Active hazards">
                {data.active_hazards.length === 0 ? (
                  <div className="flex items-center gap-2 text-sm text-text-secondary">
                    <Badge variant={scoreVariant(data.safety_score)} size="sm">Clear</Badge>
                    No hazards detected along this corridor.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {data.active_hazards.map((h, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-text-secondary">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-risk-high" />
                        {typeof h === 'string' ? h : String((h as Record<string, unknown>).description ?? (h as Record<string, unknown>).hazard ?? JSON.stringify(h))}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
