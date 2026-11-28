import React from 'react';
import { Target } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '../ui/Card';
import { Skeleton } from '../ui/Skeleton';
import { useForecastVerification } from '../../hooks/useWeather';
import {
  formatNumber,
  tempSymbol,
  toTempDelta,
  toTempValue,
  type TempUnit,
} from '../../lib/formatters';
import type { VerificationModelStats } from '../../types/extra';

const MODEL_LABEL: Record<string, string> = {
  xgboost_blend: 'WeatherGPT (XGBoost blend)',
  persistence: 'Persistence (same as now)',
  open_meteo_nwp: 'Open-Meteo forecast',
  xgboost_rain: 'WeatherGPT rain classifier',
  open_meteo_rain: 'Open-Meteo rain probability',
  climatology_rain: 'Climatology (training base rate)',
};

const MODEL_COLOR: Record<string, string> = {
  xgboost_blend: '#2563eb',
  persistence: '#9ca3af',
  open_meteo_nwp: '#f59e0b',
  xgboost_rain: '#2563eb',
  open_meteo_rain: '#f59e0b',
  climatology_rain: '#9ca3af',
};

const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);

const signed = (v: number | null, unit: TempUnit) => {
  if (v == null) return '—';
  const d = toTempDelta(v, unit);
  return `${d > 0 ? '+' : ''}${formatNumber(d, 2)}`;
};

interface ForecastVerificationCardProps {
  temperatureUnit?: TempUnit;
}

export const ForecastVerificationCard: React.FC<ForecastVerificationCardProps> = ({
  temperatureUnit = 'celsius',
}) => {
  const { data, isLoading, isError } = useForecastVerification();
  const unitSym = tempSymbol(temperatureUnit);
  const convOpt = (val: number | null | undefined) =>
    val == null ? null : Number(toTempValue(val, temperatureUnit).toFixed(2));
  const verified = data?.models.reduce((n, m) => Math.max(n, m.n), 0) ?? 0;
  const best = data?.models
    .filter((m): m is VerificationModelStats & { mae: number } => m.mae != null)
    .sort((a, b) => a.mae - b.mae)[0];
  const byTargetTs = new Map<
    number,
    {
      ts: number;
      label: string;
      actual: number | null;
      xgboost_blend: number | null;
      persistence: number | null;
      open_meteo_nwp: number | null;
    }
  >();
  for (const r of data?.recent ?? []) {
    const ts = r.target_time * 1000;
    byTargetTs.set(ts, {
      ts,
      label: new Date(ts).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
      actual: convOpt(r.actual),
      xgboost_blend: convOpt(r.xgboost_blend),
      persistence: convOpt(r.persistence),
      open_meteo_nwp: convOpt(r.open_meteo_nwp),
    });
  }
  const chart = Array.from(byTargetTs.values()).sort((a, b) => a.ts - b.ts);
  const tickStep = Math.max(1, Math.ceil(chart.length / 5));
  const chartTicks = Array.from(
    new Set(chart.filter((_, idx) => idx % tickStep === 0 || idx === chart.length - 1).map((c) => c.ts)),
  );

  return (
    <Card
      title="Live forecast accuracy (T+24h)"
      subtitle={`Forecasts issued by this server, scored once the target hour has passed · last ${data?.window_days ?? 30} days`}
      headerAction={<Target className="h-4 w-4 text-text-muted" />}
    >
      {isLoading && <Skeleton className="h-40 w-full" />}
      {isError && <p className="text-sm text-text-muted">Could not load verification data.</p>}
      {data && (
        <div className="space-y-4">
          {verified === 0 ? (
            <p className="rounded-btn bg-app-subtle px-3 py-2.5 text-sm text-text-secondary">
              No forecasts verified yet. Forecasts are logged hourly; the first ones can be scored 24 hours after they are
              issued. {data.pending > 0 && <span className="tabular-nums">{data.pending} waiting.</span>}
            </p>
          ) : (
            best && (
              <p className="text-sm text-text-secondary">
                Most accurate so far: <strong className="text-text-primary">{MODEL_LABEL[best.model] ?? best.model}</strong>{' '}
                ({formatNumber(toTempDelta(best.mae, temperatureUnit), 2)} {unitSym} mean error over {best.n} forecasts).
              </p>
            )
          )}

          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-left text-xs" aria-label="Live forecast accuracy by model">
              <thead className="bg-app-subtle border-y border-border-subtle text-text-secondary font-medium">
                <tr>
                  <th className="py-2.5 px-5">Model</th>
                  <th className="py-2.5 px-5 tabular-nums">Verified</th>
                  <th className="py-2.5 px-5 tabular-nums">MAE ({unitSym})</th>
                  <th className="py-2.5 px-5 tabular-nums">RMSE ({unitSym})</th>
                  <th className="py-2.5 px-5 tabular-nums">Bias ({unitSym})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-text-primary">
                {data.models.map((m) => (
                  <tr key={m.model}>
                    <td className="py-2.5 px-5 font-medium">
                      <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: MODEL_COLOR[m.model] }} />
                      {MODEL_LABEL[m.model] ?? m.model}
                    </td>
                    <td className="py-2.5 px-5 font-mono tabular-nums">{m.n}</td>
                    <td className="py-2.5 px-5 font-mono tabular-nums">{m.mae == null ? '—' : formatNumber(toTempDelta(m.mae, temperatureUnit), 2)}</td>
                    <td className="py-2.5 px-5 font-mono tabular-nums">{m.rmse == null ? '—' : formatNumber(toTempDelta(m.rmse, temperatureUnit), 2)}</td>
                    <td className="py-2.5 px-5 font-mono tabular-nums">{signed(m.bias, temperatureUnit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {chart.length > 1 && (
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ top: 10, right: 38, bottom: 4, left: -4 }}>
                  <CartesianGrid stroke="var(--color-border-subtle)" strokeDasharray="3 4" vertical={false} />
                  <XAxis
                    dataKey="ts"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    ticks={chartTicks}
                    tickFormatter={(ms) =>
                      new Date(Number(ms)).toLocaleString(undefined, {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    }
                    tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }}
                    padding={{ left: 28, right: 28 }}
                    minTickGap={36}
                  />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} unit={unitSym} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8 }}
                    labelFormatter={(_label, payload) => payload?.[0]?.payload?.label ?? ''}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    dataKey="actual"
                    name="Actual"
                    stroke="#0f766e"
                    strokeWidth={2.25}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                  {(['xgboost_blend', 'open_meteo_nwp', 'persistence'] as const).map((k) => (
                    <Line
                      key={k}
                      dataKey={k}
                      name={MODEL_LABEL[k]}
                      stroke={MODEL_COLOR[k]}
                      strokeWidth={1.75}
                      dot={{ r: 2.5 }}
                      strokeDasharray={k === 'persistence' ? '4 3' : undefined}
                      connectNulls
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="space-y-2 border-t border-border-subtle pt-4">
            <div className="text-sm font-medium text-text-primary">Rain in the target hour</div>
            <p className="text-2xs text-text-muted">
              Event: {data.rain.event}. Scored by Brier score (lower is better, 0 is perfect). {data.rain.pending} waiting.
            </p>
            <div className="overflow-x-auto -mx-5">
              <table className="w-full text-left text-xs" aria-label="Live rain forecast accuracy by model">
                <thead className="bg-app-subtle border-y border-border-subtle text-text-secondary font-medium">
                  <tr>
                    <th className="py-2.5 px-5">Model</th>
                    <th className="py-2.5 px-5 tabular-nums">Verified</th>
                    <th className="py-2.5 px-5 tabular-nums">Brier</th>
                    <th className="py-2.5 px-5 tabular-nums">Avg. forecast</th>
                    <th className="py-2.5 px-5 tabular-nums">Rained</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-text-primary">
                  {data.rain.models.map((m) => (
                    <tr key={m.model}>
                      <td className="py-2.5 px-5 font-medium">
                        <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: MODEL_COLOR[m.model] }} />
                        {MODEL_LABEL[m.model] ?? m.model}
                      </td>
                      <td className="py-2.5 px-5 font-mono tabular-nums">{m.n}</td>
                      <td className="py-2.5 px-5 font-mono tabular-nums">{m.brier == null ? '—' : formatNumber(m.brier, 3)}</td>
                      <td className="py-2.5 px-5 font-mono tabular-nums">{pct(m.mean_probability)}</td>
                      <td className="py-2.5 px-5 font-mono tabular-nums">{pct(m.observed_frequency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-2xs text-text-muted">
            Truth: {data.truth_source}. {data.pending} forecasts waiting for their target hour · {data.locations} location(s).
          </p>
        </div>
      )}
    </Card>
  );
};
