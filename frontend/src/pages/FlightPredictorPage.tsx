import React, { useState } from 'react';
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
} from '../hooks/useWeather';
import { FlightLocationInput } from '../components/flight/FlightLocationInput';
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

interface FlightPredictorPageProps {
  temperatureUnit?: TempUnit;
  precipitationUnit?: PrecipUnit;
}

export const FlightPredictorPage: React.FC<FlightPredictorPageProps> = ({
  temperatureUnit = 'celsius',
  precipitationUnit = 'mm',
}) => {
  const [origin, setOrigin] = useState('Bengaluru (BLR)');
  const [destination, setDestination] = useState('New Delhi (DEL)');
  const [depInput, setDepInput] = useState('');
  const [queryParams, setQueryParams] = useState<{ o: string; d: string; t?: string }>({
    o: 'Bengaluru (BLR)',
    d: 'New Delhi (DEL)',
  });

  const { data: airports } = useFlightAirports();
  const { data, isFetching, isError, error, refetch } = useFlightPrediction(
    queryParams.o,
    queryParams.d,
    queryParams.t,
    true
  );
  const { data: bench, isError: benchMissing } = useFlightBenchmarks();

  const submit = (o = origin, d = destination, t = depInput) => {
    setQueryParams({
      o: o.trim(),
      d: d.trim(),
      t: t.trim() ? new Date(t).toISOString() : undefined,
    });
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
    label: fmtUtc(slot.departure_utc).replace(' UTC', ''),
    risk: data?.ml_model_available && slot.ml_probability_pct != null ? slot.ml_probability_pct : slot.icao_risk_pct,
    icao_risk: slot.icao_risk_pct,
    hazard: slot.primary_hazard,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Flight Cancellation Predictor"
        subtitle="Calibrated weather-cancellation AI prediction, ICAO visibility/crosswind limits, and 7-day flight departure timing."
      />

      {/* Search Bar */}
      <Card>
        <form
          className="grid gap-3 md:grid-cols-[1fr_auto_1fr_1.1fr_auto] md:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FlightLocationInput
            id="flight-origin"
            label="From (Place, City, or Airport Code)"
            value={origin}
            onChange={setOrigin}
            airports={airports ?? []}
            placeholder="e.g. Bengaluru, Jaipur, Paris, DEL"
          />

          <button
            type="button"
            onClick={swap}
            title="Swap departure and arrival places"
            aria-label="Swap departure and arrival places"
            className="mb-0.5 flex h-9 w-9 items-center justify-center rounded-btn border border-border-default bg-app-subtle text-text-secondary hover:text-text-primary"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>

          <FlightLocationInput
            id="flight-destination"
            label="To (Place, City, or Airport Code)"
            value={destination}
            onChange={setDestination}
            airports={airports ?? []}
            placeholder="e.g. New Delhi, Goa, London, JFK"
          />

          <label className="space-y-1">
            <span className="flex items-center gap-1 text-xs text-text-secondary">
              <CalendarClock className="h-3 w-3" /> Departure Time (Optional)
            </span>
            <input
              type="datetime-local"
              className={inputCls}
              value={depInput}
              onChange={(e) => setDepInput(e.target.value)}
            />
          </label>

          <Button type="submit" disabled={isFetching}>
            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plane className="h-4 w-4" />}
            Predict Flight
          </Button>
        </form>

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

      {/* Honest Model Mode Banner */}
      {data && (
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
              ? fmtUtc(data.best_departure_slot.departure_utc).split(',')[0]
              : '—'
          }
          icon={<CheckCircle2 className="h-4 w-4" />}
          trendText={
            data?.best_departure_slot
              ? `${
                  data.ml_model_available && data.best_departure_slot.ml_probability_pct != null
                    ? data.best_departure_slot.ml_probability_pct
                    : data.best_departure_slot.icao_risk_pct
                }% risk · ${fmtUtc(data.best_departure_slot.departure_utc).split(',')[1] || ''}`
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
              sub: `Departure ${fmtUtc(data.flight.departure_utc)}`,
              wx: sel.origin_weather,
            },
            {
              title: `Destination: ${data.flight.destination.iata} (${data.flight.destination.city})`,
              sub: `Est. Arrival ${fmtUtc(data.flight.arrival_utc)}`,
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
