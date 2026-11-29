import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  BrainCircuit,
  MessageSquare,
  Settings as SettingsIcon,
  ActivitySquare,
  Navigation,
  MapPinned,
  Siren,
  BarChart3,
  Waves,
  Plane,
  MoreHorizontal,
  X,
} from 'lucide-react';

export const Sidebar: React.FC<{ skyLabel?: string }> = ({ skyLabel }) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const { pathname } = useLocation();
  const drawerRef = useRef<HTMLDivElement>(null);

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', mobileLabel: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/explainability', label: 'Explainability', mobileLabel: 'Explain', icon: <BrainCircuit className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/alerts', label: 'Alerts', mobileLabel: 'Alerts', icon: <Siren className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/route', label: 'Route Shield', mobileLabel: 'Route', icon: <Navigation className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/flights', label: 'Flight Risk', mobileLabel: 'Flights', icon: <Plane className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/microclimates', label: 'Microclimates', mobileLabel: 'Zones', icon: <MapPinned className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/flood-twin', label: 'Flood Twin', mobileLabel: 'Flood', icon: <Waves className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/chat', label: 'Weather Chat', mobileLabel: 'Chat', icon: <MessageSquare className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/benchmarks', label: 'Benchmarks', mobileLabel: 'Benchmarks', icon: <BarChart3 className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/settings', label: 'Settings', mobileLabel: 'Settings', icon: <SettingsIcon className="w-4 h-4 stroke-[1.75]" /> },
    { to: '/admin', label: 'Admin & Ops', mobileLabel: 'Admin', icon: <ActivitySquare className="w-4 h-4 stroke-[1.75]" /> },
  ];

  const primaryMobilePaths = ['/dashboard', '/route', '/flights', '/chat'];
  const mobilePrimary = navItems.filter((item) => primaryMobilePaths.includes(item.to));
  const mobileMore = navItems.filter((item) => !primaryMobilePaths.includes(item.to));
  const moreIsActive = mobileMore.some((item) => pathname.startsWith(item.to));

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    const onDocDown = (e: MouseEvent) => {
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocDown);
    };
  }, [moreOpen]);

  return (
    <>
      {/* Desktop & Tablet Sidebar */}
      <aside className="hidden md:flex flex-col w-56 lg:w-60 border-r border-border-subtle/80 bg-app-surface/55 backdrop-blur-xl p-3 shrink-0 min-h-[calc(100vh-3.5rem)]">
        <nav className="space-y-1" aria-label="Main Navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `group relative flex items-center gap-2.5 px-3 py-2.5 rounded-xl font-medium text-xs transition-all duration-150 ${
                  isActive
                    ? 'bg-accent/12 text-accent font-semibold ring-1 ring-accent/20 shadow-sm'
                    : 'text-text-secondary hover:text-text-primary hover:bg-app-surface/70'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-accent" />
                  )}
                  <span className={`${isActive ? 'text-accent' : 'text-text-muted group-hover:text-text-secondary'}`}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto rounded-xl border border-border-subtle/80 bg-app-surface/65 backdrop-blur-md px-3 py-2.5 text-2xs text-text-muted space-y-1.5">
          {skyLabel && (
            <div className="flex items-center justify-between">
              <span>Panel tint</span>
              <span className="font-mono capitalize text-text-secondary">{skyLabel}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span>Version</span>
            <span className="font-mono text-text-secondary">v0.1.0</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Model Core</span>
            <span className="font-mono text-text-secondary">Calibrated</span>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation: 4 primary tabs + More sheet */}
      <div ref={drawerRef} className="md:hidden">
        {moreOpen && (
          <div
            role="dialog"
            aria-label="More Navigation Tools"
            className="fixed bottom-14 left-3 right-3 z-50 rounded-card border border-border-default bg-app-surface p-2 shadow-floating"
          >
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-border-subtle mb-1">
              <span className="text-2xs font-semibold uppercase tracking-wide text-text-muted">All Tools</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-1 rounded text-text-muted hover:text-text-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {mobileMore.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-2.5 py-2 rounded-btn text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-accent/10 text-accent font-semibold'
                        : 'text-text-secondary hover:bg-app-subtle hover:text-text-primary'
                    }`
                  }
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        )}

        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-0 left-0 right-0 z-40 bg-app-surface/95 backdrop-blur-md border-t border-border-subtle px-1 py-1 grid grid-cols-5 gap-1"
        >
          {mobilePrimary.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1.5 px-1 rounded-btn text-2xs font-medium transition-colors ${
                  isActive ? 'text-accent font-semibold' : 'text-text-muted hover:text-text-primary'
                }`
              }
            >
              {item.icon}
              <span className="mt-1 text-[10px] truncate">{item.mobileLabel}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-label="More tools"
            className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-btn text-2xs font-medium transition-colors ${
              moreOpen || moreIsActive ? 'text-accent font-semibold' : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <MoreHorizontal className="w-4 h-4 stroke-[1.75]" />
            <span className="mt-1 text-[10px]">More</span>
            {moreIsActive && !moreOpen && (
              <span className="absolute top-1 right-3 h-1.5 w-1.5 rounded-full bg-accent" />
            )}
          </button>
        </nav>
      </div>
    </>
  );
};
