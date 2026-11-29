import React from 'react';
import { Skeleton } from './Skeleton';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface StatTileProps {
  label: string;
  value: string | number | null | undefined;
  unit?: string;
  trendText?: string;
  trendDirection?: 'up' | 'down' | 'neutral';
  icon?: React.ReactNode;
  loading?: boolean;
}

export const StatTile: React.FC<StatTileProps> = ({
  label,
  value,
  unit,
  trendText,
  trendDirection,
  icon,
  loading = false,
}) => {
  if (loading) {
    return (
      <div className="bg-app-surface/85 backdrop-blur-md border border-border-subtle/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-card">
        <div className="flex items-center justify-between text-text-muted mb-2">
          <span className="text-[11px] uppercase tracking-[0.11em] font-medium text-text-muted">{label}</span>
          {icon && (
            <span className="w-7 h-7 rounded-full bg-app-subtle border border-border-subtle flex items-center justify-center text-text-muted opacity-50">
              {icon}
            </span>
          )}
        </div>
        <div className="my-2">
          <Skeleton className="h-7 w-28 rounded-md" />
        </div>
        <div className="flex items-center gap-1.5 text-2xs text-text-muted">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping inline-block" />
          <span>Fetching Open-Meteo...</span>
        </div>
      </div>
    );
  }

  const displayVal = value !== null && value !== undefined && value !== '' ? String(value) : '—';

  return (
    <div className="bg-app-surface/85 backdrop-blur-md border border-border-subtle/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-card hover:border-border-default hover:-translate-y-0.5 transition-all duration-200">
      <div className="flex items-center justify-between gap-2 text-text-muted mb-2">
        <span className="text-[11px] uppercase tracking-[0.11em] font-medium text-text-muted leading-snug">{label}</span>
        {icon && (
          <span className="w-7 h-7 rounded-full bg-app-subtle/90 border border-border-subtle flex items-center justify-center text-accent shrink-0">
            {icon}
          </span>
        )}
      </div>

      <div className="flex items-baseline gap-1.5 my-0.5">
        <span className="text-stat font-semibold tracking-tight text-text-primary tabular-nums">
          {displayVal}
        </span>
        {unit && <span className="text-xs font-normal text-text-muted">{unit}</span>}
      </div>

      {trendText ? (
        <div className="flex items-center gap-1 text-2xs text-text-muted mt-1.5 tabular-nums">
          {trendDirection === 'up' && <TrendingUp className="w-3 h-3 text-text-secondary" />}
          {trendDirection === 'down' && <TrendingDown className="w-3 h-3 text-text-secondary" />}
          {trendDirection === 'neutral' && <Minus className="w-3 h-3 text-text-muted" />}
          <span>{trendText}</span>
        </div>
      ) : (
        <div className="h-4 mt-1.5" />
      )}
    </div>
  );
};
