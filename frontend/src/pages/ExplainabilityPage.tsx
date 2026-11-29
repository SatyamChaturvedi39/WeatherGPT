import React from 'react';
import { Info, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Cell,
  ReferenceLine,
} from 'recharts';
import { useForecastExplain } from '../hooks/useWeather';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Tooltip } from '../components/ui/Tooltip';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { PageHeader } from '../components/layout/PageHeader';
import {
  formatTemperature,
  tempSymbol,
  toTempDelta,
  type TempUnit,
} from '../lib/formatters';

interface ExplainabilityPageProps {
  location: { name: string; lat: number; lon: number };
  temperatureUnit?: TempUnit;
}

export const ExplainabilityPage: React.FC<ExplainabilityPageProps> = ({
  location,
  temperatureUnit = 'celsius',
}) => {
  const {
    data: explain,
    isLoading,
    isError,
    refetch,
  } = useForecastExplain(location.lat, location.lon, 'temperature_2m', 24);

  const unitSym = tempSymbol(temperatureUnit);
  const chartData = (explain?.top_contributions || []).map((c) => ({
    name: c.display_name,
    shap: Number(toTempDelta(c.shap_value, temperatureUnit).toFixed(2)),
    featureValue: c.value,
  }));

  const netDiff = explain ? toTempDelta(explain.predicted_value - explain.base_value, temperatureUnit) : 0;
  const baseFmt = formatTemperature(explain?.base_value, temperatureUnit);
  const predFmt = formatTemperature(explain?.predicted_value, temperatureUnit);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="TreeSHAP Attribution"
        title={`Forecast Explainability — ${location.name}`}
        subtitle="Transparent machine learning attributions using exact TreeSHAP on WeatherGPT's T+24h XGBoost point model."
        onRefresh={() => refetch()}
        isRefreshing={isLoading}
      />

      {/* Active Model Specification Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-app-surface border border-border-subtle rounded-card p-4 shadow-card text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info" size="sm">Active Model: XGBoost Point Regressor</Badge>
          <Badge variant="neutral" size="sm">Target: Temperature ({unitSym})</Badge>
          <Badge variant="neutral" size="sm">Horizon: T+24h</Badge>
        </div>
        <span className="text-2xs text-text-muted">Exact TreeSHAP (N=100 training background)</span>
      </div>

      {isError ? (
        <ErrorState
          title="Could not calculate feature attributions"
          message="Failed to generate SHAP explanation values for this location."
          onRetry={refetch}
        />
      ) : (
        <>
          {/* Plain language summary card */}
          <div className="bg-app-surface border-l-4 border-l-accent border-y border-r border-border-subtle rounded-card p-4 shadow-card">
            <div className="flex items-start gap-3">
              <Info className="w-4 h-4 text-accent shrink-0 mt-0.5 stroke-[1.75]" />
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-sm text-text-primary">
                    Why this forecast? (+24h Temperature)
                  </h3>
                  <Tooltip
                    content={
                      <span>
                        Calculated by computing Shapley values comparing the trained XGBoost prediction
                        against the training background baseline expectation E[f(x)].
                      </span>
                    }
                  />
                </div>
                {isLoading ? (
                  <Skeleton className="h-4 w-3/4" />
                ) : (
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {explain?.explanation_summary || 'Local weather persistence drives the primary forecast trend.'}
                  </p>
                )}
                {explain && (
                  <div className="flex flex-wrap items-center gap-4 text-2xs font-mono text-text-muted pt-2 border-t border-border-subtle mt-2">
                    <span>Base Expectation: <strong className="text-text-primary">{baseFmt.value}{baseFmt.unit}</strong></span>
                    <span>Forecast: <strong className="text-accent">{predFmt.value}{predFmt.unit}</strong></span>
                    <span>
                      Net Model Delta:{' '}
                      <strong className={netDiff >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-text-muted'}>
                        {netDiff >= 0 ? '+' : ''}
                        {netDiff.toFixed(2)}{unitSym}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Attribution Chart */}
          <Card
            title="Feature Attribution Breakdown"
            subtitle="Positive values push the forecast higher than seasonal baseline; negative values lower it."
          >
            {isLoading ? (
              <div className="h-64 flex flex-col items-center justify-center text-xs text-text-muted gap-2">
                <div className="h-4 w-40 bg-border-subtle/70 animate-pulse rounded" />
                <span>Computing SHAP Shapley values...</span>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={chartData}
                    margin={{ top: 8, right: 24, left: 90, bottom: 0 }}
                  >
                    <XAxis
                      type="number"
                      stroke="var(--color-text-muted)"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--color-border-subtle)' }}
                    />
                    <YAxis
                      dataKey="name"
                      type="category"
                      stroke="var(--color-text-secondary)"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--color-border-subtle)' }}
                      width={130}
                    />
                    <RechartsTooltip
                      content={({ payload }) => {
                        if (!payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="floating-layer rounded-btn p-2.5 text-xs shadow-floating">
                            <div className="font-semibold text-text-primary mb-1">{d.name}</div>
                            <div className="text-text-secondary">
                              Observed Input: <span className="font-mono text-text-primary">{d.featureValue}</span>
                            </div>
                            <div className="text-text-muted text-2xs mt-0.5">
                              SHAP Impact:{' '}
                              <strong className={d.shap >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-text-secondary'}>
                                {d.shap > 0 ? `+${d.shap}` : d.shap}
                              </strong>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <ReferenceLine x={0} stroke="var(--color-border-default)" strokeDasharray="2 2" />
                    <Bar dataKey="shap" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                      {chartData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.shap >= 0 ? '#10b981' : '#64748b'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          {/* Feature Contribution Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {explain?.top_contributions.map((c, i) => {
              const delta = toTempDelta(c.shap_value, temperatureUnit);
              return (
                <div
                  key={i}
                  className="bg-app-surface border border-border-subtle rounded-card p-4 shadow-card flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-medium text-text-primary">{c.display_name}</div>
                    <div className="text-2xs text-text-muted mt-0.5 font-mono">
                      Feature: {c.feature} • Observed: {c.value}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`flex items-center justify-end gap-0.5 font-mono font-semibold text-sm ${
                        delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-text-muted'
                      }`}
                    >
                      {delta >= 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5 stroke-[2]" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5 stroke-[2]" />
                      )}
                      {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)} {unitSym}
                    </div>
                    <span className="text-2xs text-text-muted capitalize">
                      {c.impact.replace('_', ' ')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
