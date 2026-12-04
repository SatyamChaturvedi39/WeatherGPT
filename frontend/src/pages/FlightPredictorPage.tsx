import React, { useMemo, useState } from 'react';
import {
  Plane,
  ArrowLeftRight,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eye,
  Wind,
  CloudLightning,
  CloudRain,
  Loader2,
  Sparkles,
  CalendarClock,
  Info,
  Radio,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { PageHeader } from '../components/layout/PageHeader';
import { Card } from '../components/ui/Card';
import { StatTile } from '../components/ui/StatTile';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/ErrorState';
import {
  useFlightAirports,
  useFlightPrediction,
  useFlightBenchmarks,
  useFlightLiveTraffic,
} from '../hooks/useWeather';
import { FlightLocationInput, normalizePlaceKey } from '../components/flight/FlightLocationInput';
import {
  formatPrecipitation,
  formatTempDelta,
  formatWindSpeed,
  type PrecipUnit,
  type TempUnit,
} from '../lib/formatters';

const PRESETS: Array<[string, string, string]> = [
  ['Bengaluru (BLR)', 'New Delhi (DEL)', 'Bengaluru → Delhi'],
  ['Mumbai (BOM)', 'New Delhi (DEL)', 'Mumbai → Delhi'],
  ['Bengaluru (BLR)', 'Mumbai (BOM)', 'Bengaluru → Mumbai'],
  ['Chicago (ORD)', 'New York (JFK)', 'Chicago → New York'],
  ['Denver (DEN)', 'San Francisco (SFO)', 'Denver → San Francisco'],
];

const inputCls =
  'w-full rounded-input border border-border-default bg-app-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none';

const fmtVis = (meters: number) =>
  meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;

const fmtUtc = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }) + ' UTC';
};

const fmtAirportLocal = (iso: string, tz?: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: tz || Intl.DateTimeFormat().resolvedOptions().timeZone,
      timeZoneName: 'short',
    });
  } catch {
    return fmtUtc(iso);
  }
};

/** Format any Date or ISO timestamp into YYYY-MM-DDTHH:mm in the browser's local timezone for <input type="datetime-local">. */
const toLocalDatetimeInput = (dt: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
};

const defaultDepartureInput = (): string => {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 2);
  return toLocalDatetimeInput(d);
};

interface FlightPredictorPageProps {
  temperatureUnit?: TempUnit;
  precipitationUnit?: PrecipUnit;
}

export const FlightPredictorPage: React.FC<FlightPredictorPageProps> = ({
  temperatureUnit = 'celsius',
  precipitationUnit = 'mm',
}) => {
  const initialDep = useMemo(() => defaultDepartureInput(), []);
  const minDepInput = useMemo(() => toLocalDatetimeInput(new Date()), []);
  const maxDepInput = useMemo(
    () => toLocalDatetimeInput(new Date(Date.now() + 45 * 24 * 3600 * 1000)),
    []
  );
  const [origin, setOrigin] = useState('Bengaluru (BLR)');
  const [destination, setDestination] = useState('New Delhi (DEL)');
  const [depInput, setDepInput] = useState(initialDep);
  const [slotFilter, setSlotFilter] = useState<'24h' | '2_3d' | '4_6d' | 'all'>('24h');
  const [queryParams, setQueryParams] = useState<{ o: string; d: string; t?: string }>({
    o: 'Bengaluru (BLR)',
    d: 'New Delhi (DEL)',
    t: new Date(initialDep).toISOString(),
  });

  const { data: airports } = useFlightAirports();

  const validationError = useMemo(() => {
    const a = normalizePlaceKey(origin, airports ?? []);
    const b = normalizePlaceKey(destination, airports ?? []);
    if (a.city && b.city && ((a.iata && b.iata && a.iata === b.iata) || a.city === b.city)) {
      return 'Destination airport cannot be the same as origin airport.';
    }
    if (depInput.trim()) {
      const parsed = new Date(depInput);
      if (isNaN(parsed.getTime())) {
        return 'Enter a valid departure date and local time.';
      }
      if (parsed.getTime() < Date.now() - 10 * 60 * 1000) {
        return 'Departure time cannot be in the past.';
      }
      if (parsed.getTime() > Date.now() + 45 * 24 * 3600 * 1000) {
        return 'Select a departure date within the next 45 days.';
      }
    }
    return null;
  }, [origin, destination, depInput, airports]);

  const { data, isFetching, isError, error, refetch } = useFlightPrediction(
    queryParams.o,
    queryParams.d,
    queryParams.t,
    true
  );
  const { data: bench, isError: benchMissing } = useFlightBenchmarks();
  const {
    data: liveTraffic,
    isFetching: liveTrafficLoading,
    refetch: refetchLiveTraffic,
  // Use the submitted query, not data.flight.origin.iata: for places outside the
  // airport registry the backend derives a display code from the city name
  // (Denpasar -> "DEN"), which would resolve to a different, real airport.
  } = useFlightLiveTraffic(queryParams.o, true);

  const submit = (o = origin, d = destination, t = depInput) => {
    const a = normalizePlaceKey(o, airports ?? []);
    const b = normalizePlaceKey(d, airports ?? []);
    if (a.city && b.city && ((a.iata && b.iata && a.iata === b.iata) || a.city === b.city)) {
      return;
    }
    setQueryParams({
      o: o.trim(),
      d: d.trim(),
      t: t.trim() ? new Date(t).toISOString() : undefined,
    });
  };

  const selectScheduleSlot = (isoUtc: string) => {
    const dt = new Date(isoUtc);
    if (!isNaN(dt.getTime())) {
      const localVal = toLocalDatetimeInput(dt);
      setDepInput(localVal);
      // The slot belongs to the corridor on screen, not to whatever is half-typed
      // in the From/To boxes, so reuse the submitted corridor and resync the inputs.
      setOrigin(queryParams.o);
      setDestination(queryParams.d);
      setQueryParams({ o: queryParams.o, d: queryParams.d, t: dt.toISOString() });
    }
  };

  const swap = () => {
    setOrigin(destination);
    setDestination(origin);
    submit(destination, origin, depInput);
  };

  const sel = data?.selected_slot;
  const ml = sel?.ml_prediction;
  const icao = sel?.icao_assessment;
  const displayRiskPct = ml ? ml.calibrated_probability_pct : icao?.disruption_score_pct;

  const chartData = (data?.timeline ?? []).map((slot) => ({
    label: fmtAirportLocal(slot.departure_utc, data?.flight.origin.tz).replace(/\s+[A-Z+0-9:-]+$/, ''),
    risk: data?.ml_model_available && slot.ml_probability_pct != null ? slot.ml_probability_pct : slot.icao_risk_pct,
    icao_risk: slot.icao_risk_pct,
    hazard: slot.primary_hazard,
  }));

  const filteredSlots = useMemo(() => {
    const all = data?.timeline ?? [];
    if (slotFilter === '24h') return all.slice(0, 8);
    if (slotFilter === '2_3d') return all.slice(8, 24);
    if (slotFilter === '4_6d') return all.slice(24, 48);
    return all;
  }, [data?.timeline, slotFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Aviation Meteorology · Risk & Radar"
        title="Flight Cancellation Predictor"
        subtitle="Calibrated weather-cancellation AI prediction, interactive departure windows, live OpenSky ADS-B radar, and ICAO limits."
      />

      {/* Search Bar */}
      <Card className="relative z-30">
        <form
          className="grid gap-3 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_auto] lg:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FlightLocationInput
            id="flight-origin"
            label="From (Place, City, or Airport Code)"
            value={origin}
            excludedValue={destination}
            onChange={setOrigin}
            airports={airports ?? []}
            placeholder="e.g. Bengaluru, Jaipur, DEL"
          />

          <button
            type="button"
            onClick={swap}
            title="Swap departure and arrival places"
            aria-label="Swap departure and arrival places"
            className="flex h-9 items-center justify-center gap-1.5 rounded-btn border border-border-default bg-app-subtle px-3 text-xs text-text-secondary hover:text-text-primary lg:mb-0.5 lg:w-9 lg:px-0"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span className="lg:hidden">Swap</span>
          </button>

          <FlightLocationInput
            id="flight-destination"
            label="To (Place, City, or Airport Code)"
            value={destination}
            excludedValue={origin}
            onChange={setDestination}
            airports={airports ?? []}
            placeholder="e.g. New Delhi, Goa, London"
          />

          <label className="space-y-1">
            <span className="flex items-center gap-1 text-xs text-text-secondary">
              <CalendarClock className="h-3 w-3" /> Departure Date &amp; Local Time
            </span>
            <input
              type="datetime-local"
              className={inputCls}
              value={depInput}
              min={minDepInput}
              max={maxDepInput}
              onChange={(e) => setDepInput(e.target.value)}
            />
          </label>

          <Button type="submit" disabled={isFetching || Boolean(validationError)}>
            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plane className="h-4 w-4" />}
            Predict Flight
          </Button>
        </form>

        {validationError ? (
          <div role="alert" className="mt-2.5 flex items-center gap-2 rounded-btn border border-risk-high-border bg-risk-high-bg px-3 py-1.5 text-xs text-risk-high">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{validationError}</span>
          </div>
        ) : (
          <p className="mt-2 text-2xs text-text-muted">
            Select dates from today up to 45 days ahead (days 1–16 use live NWP forecasts; days 17–45 use prior-year seasonal weather).
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2 text-2xs text-text-muted">
          Quick corridors:
          {PRESETS.map(([o, d, label]) => (
            <button
              key={label}
              type="button"
              className="rounded-full border border-border-subtle bg-app-subtle px-2.5 py-1 text-text-secondary hover:text-text-primary"
              onClick={() => {
                setOrigin(o);
                setDestination(d);
                submit(o, d, depInput);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      {isError && (
        <ErrorState
          message={(error as Error)?.message || 'Failed to evaluate aviation forecast.'}
          onRetry={() => refetch()}
        />
      )}

      {/* Evaluated Flight Window Summary + Honest Model Mode Banner */}
      {data && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-border-subtle bg-app-surface/90 px-4 py-3 text-xs shadow-card">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="info" size="sm">Evaluated Departure Window</Badge>
                {data.horizon_mode === 'long_range_climatology_analog' && (
                  <Badge variant="risk-moderate" size="sm">Long-Range Seasonal Baseline (&gt;15d)</Badge>
                )}
                <span className="font-semibold text-text-primary">
                  {data.flight.origin.iata} → {data.flight.destination.iata}
                </span>
                <span className="text-text-muted">({data.flight.distance_km.toLocaleString()} km · ~{data.flight.estimated_flight_hours} hrs flight)</span>
              </div>
              <div className="text-text-secondary">
                Departs{' '}
                <strong className="text-text-primary">{fmtAirportLocal(data.flight.departure_utc, data.flight.origin.tz)}</strong>{' '}
                <span className="text-text-muted">({fmtUtc(data.flight.departure_utc)})</span>
                {' · '}Est. Arrival{' '}
                <strong className="text-text-primary">{fmtAirportLocal(data.flight.arrival_utc, data.flight.destination.tz)}</strong>
              </div>
              {data.horizon_note && data.horizon_mode === 'long_range_climatology_analog' && (
                <div className="text-2xs text-text-muted">{data.horizon_note}</div>
              )}
            </div>
            <a
              href={`https://www.google.com/travel/flights?q=Flights%20to%20${encodeURIComponent(data.flight.destination.city)}%20from%20${encodeURIComponent(data.flight.origin.city)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-app-subtle px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/10 shrink-0 transition-colors"
            >
              Commercial Carrier Timetables <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div
            className={`flex items-start gap-3 rounded-card border p-4 text-xs ${
              data.ml_model_available
                ? 'border-blue-500/30 bg-blue-500/10 text-text-primary'
                : 'border-risk-moderate-border bg-risk-moderate-bg text-text-primary'
            }`}
          >
            {data.ml_model_available ? (
              <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-risk-moderate" />
            )}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <span>
                  {data.ml_model_available
                    ? `Active AI Engine: ${ml?.model_name} (Winner: ${ml?.benchmark_winner})`
                    : 'Mode: Live ICAO Meteorological Rules (Colab ML Classifier Not Loaded Yet)'}
                </span>
                {ml && !ml.in_training_domain && (
                  <Badge variant="risk-moderate" size="sm">
                    Out-of-Domain Route Transfer
                  </Badge>
                )}
              </div>
              <p className="text-text-secondary">
                {data.ml_model_available ? ml?.domain_note : data.ml_setup_notice}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile
          loading={isFetching && !data}
          label={data?.ml_model_available ? 'Calibrated Cancel Prob.' : 'ICAO Disruption Index'}
          value={displayRiskPct != null ? displayRiskPct.toFixed(1) : '—'}
          unit="%"
          icon={<AlertTriangle className="h-4 w-4" />}
          trendText={icao ? `${icao.risk_level} Risk · ${icao.cat_minimum_status}` : undefined}
        />
        <StatTile
          loading={isFetching && !data}
          label="Safest Departure Window"
          value={
            data?.best_departure_slot
              ? fmtAirportLocal(data.best_departure_slot.departure_utc, data.flight.origin.tz).split(',')[0]
              : '—'
          }
          icon={<CheckCircle2 className="h-4 w-4" />}
          trendText={
            data?.best_departure_slot
              ? `${
                  data.ml_model_available && data.best_departure_slot.ml_probability_pct != null
                    ? data.best_departure_slot.ml_probability_pct
                    : data.best_departure_slot.icao_risk_pct
                }% risk · ${fmtAirportLocal(data.best_departure_slot.departure_utc, data.flight.origin.tz).split(',')[1] || ''}`
              : undefined
          }
        />
        <StatTile
          loading={isFetching && !data}
          label="Origin / Dest Visibility"
          value={
            sel
              ? `${fmtVis(sel.origin_weather.visibility)} / ${fmtVis(sel.destination_weather.visibility)}`
              : '—'
          }
          icon={<Eye className="h-4 w-4" />}
          trendText="CAT-III ILS requires >= 175 m"
        />
        <StatTile
          loading={isFetching && !data}
          label="Corridor Block Distance"
          value={data ? Math.round(data.flight.distance_km).toLocaleString() : '—'}
          unit="km"
          icon={<Plane className="h-4 w-4" />}
          trendText={data ? `Est. block flight time: ${data.flight.estimated_flight_hours} hrs` : undefined}
        />
      </div>

      {/* Optional Grounded LLM Operational Summary */}
      {data?.ai_advisory && (
        <Card
          title="AI Operational Briefing"
          subtitle={`Grounded live synthesis · ${data.ai_advisory.provider}`}
          headerAction={<Sparkles className="h-4 w-4 text-accent" />}
        >
          <p className="text-sm text-text-primary leading-relaxed">{data.ai_advisory.summary}</p>
        </Card>
      )}

      {/* Origin vs Destination Runway Telemetry */}
      {data && sel && (
        <div className="grid gap-6 md:grid-cols-2">
          {[
            {
              title: `Origin: ${data.flight.origin.iata} (${data.flight.origin.city})`,
              sub: `Departure ${fmtAirportLocal(data.flight.departure_utc, data.flight.origin.tz)} (${fmtUtc(data.flight.departure_utc)})`,
              wx: sel.origin_weather,
            },
            {
              title: `Destination: ${data.flight.destination.iata} (${data.flight.destination.city})`,
              sub: `Est. Arrival ${fmtAirportLocal(data.flight.arrival_utc, data.flight.destination.tz)} (${fmtUtc(data.flight.arrival_utc)})`,
              wx: sel.destination_weather,
            },
          ].map((item) => (
            <Card key={item.title} title={item.title} subtitle={item.sub}>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-btn bg-app-subtle p-2.5">
                  <div className="flex items-center justify-center gap-1 text-2xs text-text-muted">
                    <Eye className="h-3 w-3" /> Visibility
                  </div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-text-primary">
                    {fmtVis(item.wx.visibility)}
                  </div>
                </div>
                <div className="rounded-btn bg-app-subtle p-2.5">
                  <div className="flex items-center justify-center gap-1 text-2xs text-text-muted">
                    <Wind className="h-3 w-3" /> Wind / Gusts
                  </div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-text-primary">
                    {formatWindSpeed(item.wx.wind_speed_10m, temperatureUnit).value} /{' '}
                    {formatWindSpeed(item.wx.wind_gusts_10m, temperatureUnit).value}{' '}
                    {formatWindSpeed(item.wx.wind_speed_10m, temperatureUnit).unit}
                  </div>
                </div>
                <div className="rounded-btn bg-app-subtle p-2.5">
                  <div className="flex items-center justify-center gap-1 text-2xs text-text-muted">
                    <CloudLightning className="h-3 w-3" /> CAPE Energy
                  </div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-text-primary">
                    {Math.round(item.wx.cape)} J/kg
                  </div>
                </div>
                <div className="rounded-btn bg-app-subtle p-2.5">
                  <div className="text-2xs text-text-muted">Fog Margin (T - Td)</div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-text-primary">
                    {formatTempDelta(item.wx.dewpoint_spread_c, temperatureUnit, 1)}
                  </div>
                </div>
                <div className="rounded-btn bg-app-subtle p-2.5">
                  <div className="text-2xs text-text-muted">Low Ceiling Cloud</div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-text-primary">
                    {Math.round(item.wx.cloud_cover_low)}%
                  </div>
                </div>
                <div className="rounded-btn bg-app-subtle p-2.5">
                  <div className="flex items-center justify-center gap-1 text-2xs text-text-muted">
                    <CloudRain className="h-3 w-3" /> Rain Rate
                  </div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-text-primary">
                    {formatPrecipitation(item.wx.precipitation, precipitationUnit).value}{' '}
                    {precipitationUnit}/h
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Timeline Chart + Hazards / SHAP */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card
          className="lg:col-span-8"
          title="6-Day Departure Risk Timeline (3-Hourly)"
          subtitle={
            data?.ml_model_available
              ? 'Calibrated ML cancellation probability (%) across scheduled departure slots'
              : 'Live ICAO meteorological hazard score (%) across upcoming 3-hour departure slots'
          }
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="flightRiskFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3563f0" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3563f0" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} minTickGap={28} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} unit="%" />
                <RechartsTooltip
                  contentStyle={{
                    background: 'var(--color-bg-elevated)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="risk"
                  name={data?.ml_model_available ? 'ML Cancel Prob (%)' : 'ICAO Disruption (%)'}
                  stroke="#3563f0"
                  strokeWidth={2}
                  fill="url(#flightRiskFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          className="lg:col-span-4"
          title={ml?.shap_drivers?.length ? 'TreeSHAP Cancellation Drivers' : 'Detected Aerodrome Hazards'}
          subtitle={ml?.shap_drivers?.length ? 'Live Shapley impact on flight risk' : 'Evaluated at origin & destination'}
        >
          {ml?.shap_drivers?.length ? (
            <div className="space-y-2.5 text-xs">
              {ml.shap_drivers.slice(0, 6).map((d) => (
                <div key={d.feature} className="flex items-center justify-between gap-2 rounded-btn bg-app-subtle p-2">
                  <div>
                    <div className="font-medium text-text-primary">{d.display_name}</div>
                    <div className="text-2xs text-text-muted">Val: {d.feature_value}</div>
                  </div>
                  <Badge variant={d.direction === 'increases_risk' ? 'risk-high' : 'risk-low'} size="sm">
                    {d.shap_value >= 0 ? '+' : ''}
                    {(d.shap_value * 100).toFixed(2)}%
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {(icao?.hazards ?? []).map((h) => (
                <div key={h} className="flex items-start gap-2 rounded-btn bg-app-subtle p-2.5 text-xs text-text-primary">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted" />
                  <span>{h}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Interactive Corridor Departure Schedule Board + Live OpenSky ADS-B Radar */}
      {data && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card
            className="lg:col-span-7"
            title="Scheduled Departure Windows Board"
            subtitle={`Select any 3-hour ${data.flight.origin.iata} → ${data.flight.destination.iata} forecast window to inspect flight cancellation drivers`}
            headerAction={
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['24h', 'Next 24h'],
                    ['2_3d', 'Days 2–3'],
                    ['4_6d', 'Days 4–6'],
                    ['all', 'All 48'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSlotFilter(key)}
                    className={`rounded-full px-2.5 py-1 text-2xs font-medium transition-colors ${
                      slotFilter === key
                        ? 'bg-accent text-accent-fg shadow-sm'
                        : 'bg-app-subtle text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-app-surface border-b border-border-subtle text-text-secondary">
                  <tr>
                    <th className="py-2 pr-3">Departure (Local)</th>
                    <th className="py-2 pr-3">Vis (Orig / Dest)</th>
                    <th className="py-2 pr-3">Max Gust</th>
                    <th className="py-2 pr-3">Risk</th>
                    <th className="py-2 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {filteredSlots.map((slot) => {
                    const isSelected = data.flight.departure_utc.slice(0, 13) === slot.departure_utc.slice(0, 13);
                    const pct = data.ml_model_available && slot.ml_probability_pct != null
                      ? slot.ml_probability_pct
                      : slot.icao_risk_pct;
                    const badgeVar =
                      slot.risk_level === 'High'
                        ? 'risk-high'
                        : slot.risk_level === 'Moderate'
                        ? 'risk-moderate'
                        : 'risk-low';
                    return (
                      <tr
                        key={slot.departure_utc}
                        className={isSelected ? 'bg-accent/10' : 'hover:bg-app-subtle/40'}
                      >
                        <td className="py-2 pr-3">
                          <div className="font-medium text-text-primary">
                            {fmtAirportLocal(slot.departure_utc, data.flight.origin.tz)}
                          </div>
                          <div className="text-2xs text-text-muted">{fmtUtc(slot.departure_utc)}</div>
                        </td>
                        <td className="py-2 pr-3 tabular-nums text-text-secondary">
                          {fmtVis(slot.orig_visibility_m)} / {fmtVis(slot.dest_visibility_m)}
                        </td>
                        <td className="py-2 pr-3 tabular-nums text-text-secondary">
                          {Math.round(Math.max(slot.orig_gusts_kmh, slot.dest_gusts_kmh))} km/h
                        </td>
                        <td className="py-2 pr-3">
                          <Badge variant={badgeVar} size="sm">
                            {pct.toFixed(1)}% · {slot.risk_level}
                          </Badge>
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => selectScheduleSlot(slot.departure_utc)}
                            className={`rounded-full px-2.5 py-1 text-2xs font-medium transition-colors ${
                              isSelected
                                ? 'bg-accent text-accent-fg'
                                : 'border border-border-default bg-app-surface text-text-primary hover:border-accent hover:text-accent'
                            }`}
                          >
                            {isSelected ? 'Selected' : 'Check Slot'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card
            className="lg:col-span-5"
            title={`Live Aircraft Near ${data.flight.origin.iata}`}
            subtitle="Real-time OpenSky ADS-B radar within ~70 km of origin airport"
            headerAction={
              <button
                type="button"
                onClick={() => refetchLiveTraffic()}
                disabled={liveTrafficLoading}
                className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-app-subtle px-2.5 py-1 text-2xs font-medium text-text-secondary hover:text-text-primary"
                title="Refresh OpenSky ADS-B telemetry"
              >
                <RefreshCw className={`h-3 w-3 ${liveTrafficLoading ? 'animate-spin' : ''}`} />
                {liveTraffic?.available ? `${liveTraffic.aircraft_count} Tracked` : 'Refresh'}
              </button>
            }
          >
            {liveTrafficLoading && !liveTraffic ? (
              <div className="flex items-center gap-2 text-xs text-text-muted py-6">
                <Loader2 className="h-4 w-4 animate-spin text-accent" /> Querying OpenSky ADS-B transponders…
              </div>
            ) : liveTraffic?.available && liveTraffic.aircraft.length > 0 ? (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {liveTraffic.aircraft.map((ac) => (
                  <div
                    key={`${ac.icao24}-${ac.callsign}`}
                    className="flex items-center justify-between gap-2 rounded-btn border border-border-subtle bg-app-subtle/50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Radio className={`h-3 w-3 shrink-0 ${ac.on_ground ? 'text-amber-500' : 'text-emerald-500'}`} />
                        <span className="font-mono font-semibold text-text-primary">{ac.callsign}</span>
                        <Badge variant={ac.on_ground ? 'risk-moderate' : 'risk-low'} size="sm">
                          {ac.on_ground ? 'On Ground' : 'Airborne'}
                        </Badge>
                      </div>
                      <div className="mt-0.5 text-2xs text-text-muted truncate">
                        {ac.origin_country} · {ac.distance_from_airport_km} km from {data.flight.origin.iata}
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0 text-2xs text-text-secondary">
                      <div>{ac.altitude_m != null ? `${ac.altitude_m.toLocaleString()} m` : 'Surface'}</div>
                      <div className="text-text-muted">{ac.velocity_kmh != null ? `${ac.velocity_kmh} km/h` : '—'}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-btn border border-border-subtle bg-app-subtle/50 p-4 text-xs text-text-secondary space-y-2">
                <div className="font-medium text-text-primary">No live ADS-B transponders returned right now</div>
                <p>{liveTraffic?.note || 'OpenSky public telemetry feed is rate-limited or quiet in this sector.'}</p>
              </div>
            )}
            <p className="mt-2.5 text-2xs text-text-muted">
              {liveTraffic?.note || 'Source: OpenSky Network real-time ADS-B state vectors.'}
            </p>
          </Card>
        </div>
      )}

      {/* Multi-Model Colab Benchmark Comparison Leaderboard */}
      <Card
        title="Colab ML Model Comparison Leaderboard"
        subtitle="Multi-architecture benchmark on real BTS weather-caused cancellations (Code B) + Open-Meteo telemetry"
      >
        {bench && !benchMissing ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle text-text-secondary">
                <tr>
                  <th className="py-2 pr-4">Model Architecture</th>
                  <th className="py-2 pr-4">PR-AUC ↑</th>
                  <th className="py-2 pr-4">ROC-AUC ↑</th>
                  <th className="py-2 pr-4">Brier Score ↓</th>
                  <th className="py-2 pr-4">Brier Skill ↑</th>
                  <th className="py-2 pr-4">Recall @ 5% FPR ↑</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {bench.model_comparison.map((row) => (
                  <tr key={row.model} className="hover:bg-app-subtle/40">
                    <td className="py-2 pr-4 font-medium text-text-primary">
                      {row.model}
                      {row.model === bench.winner_model && (
                        <Badge className="ml-2" variant="risk-low" size="sm">
                          Winner
                        </Badge>
                      )}
                    </td>
                    <td className="py-2 pr-4 tabular-nums">{row.pr_auc.toFixed(4)}</td>
                    <td className="py-2 pr-4 tabular-nums">{row.roc_auc.toFixed(4)}</td>
                    <td className="py-2 pr-4 tabular-nums">{row.brier_score.toFixed(5)}</td>
                    <td className="py-2 pr-4 tabular-nums">
                      {row.brier_skill_pct >= 0 ? '+' : ''}
                      {row.brier_skill_pct.toFixed(1)}%
                    </td>
                    <td className="py-2 pr-4 tabular-nums">{(row.recall_at_5pct_fpr * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-btn border border-border-subtle bg-app-subtle/50 p-4 text-xs text-text-secondary space-y-1.5">
            <p className="font-medium text-text-primary">Colab Benchmarks Pending Training</p>
            <p>
              Open <code>ml/notebooks/Flight_Cancellation_Prediction_Colab.ipynb</code> in Google Colab, run all cells to train &amp; compare Logistic Regression, Random Forest, Extra Trees, HistGB, XGBoost, LightGBM, CatBoost, and PyTorch Residual MLP against baselines, and extract the exported zip into <code>ml/artifacts/</code>.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
};
