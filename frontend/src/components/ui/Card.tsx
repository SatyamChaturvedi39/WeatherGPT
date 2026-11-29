import React from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  headerAction?: React.ReactNode;
  title?: string;
  subtitle?: string;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  headerAction,
  title,
  subtitle,
  ...props
}) => {
  return (
    <div
      className={`bg-app-surface/85 backdrop-blur-md border border-border-subtle/90 rounded-2xl shadow-card p-5 sm:p-6 transition-colors duration-200 ${className}`}
      {...props}
    >
      {(title || headerAction) && (
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            {title && <h3 className="text-base sm:text-[17px] font-semibold tracking-tight text-text-primary">{title}</h3>}
            {subtitle && <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">{subtitle}</p>}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>
      )}
      {children}
    </div>
  );
};
