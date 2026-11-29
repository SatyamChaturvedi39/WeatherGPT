import React from 'react';
import { formatRelativeTime } from '../../lib/formatters';
import { RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  updatedAt?: string | Date | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  eyebrow = 'WeatherGPT Intelligence',
  updatedAt,
  onRefresh,
  isRefreshing = false,
  actions,
}) => {
  const relativeTime = formatRelativeTime(updatedAt);

  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-5 border-b border-border-subtle/80">
      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-app-surface/75 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {eyebrow}
        </span>
        <h1 className="font-display text-3xl sm:text-[2.1rem] leading-[1.08] font-normal tracking-tight text-text-primary">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-sm text-text-secondary max-w-2xl leading-relaxed">{subtitle}</p>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {updatedAt && (
          <span className="rounded-full border border-border-subtle bg-app-surface/75 backdrop-blur-md px-2.5 py-1 text-2xs text-text-muted tabular-nums">
            {relativeTime}
          </span>
        )}
        {onRefresh && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh weather data"
            className="h-8 w-8 p-0 rounded-full border border-border-subtle bg-app-surface/75 backdrop-blur-md"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 stroke-[1.75] text-text-muted ${
                isRefreshing ? 'animate-spin' : ''
              }`}
            />
          </Button>
        )}
        {actions}
      </div>
    </div>
  );
};
