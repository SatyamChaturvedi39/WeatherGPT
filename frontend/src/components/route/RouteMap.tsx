import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import type { RouteForecast } from '../../types/extra';
import {
  formatPrecipitation,
  formatTemperature,
  formatWindSpeed,
  type PrecipUnit,
  type TempUnit,
} from '../../lib/formatters';

interface RouteMapProps {
  data: RouteForecast;
  temperatureUnit?: TempUnit;
  precipitationUnit?: PrecipUnit;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createPinIcon(label: string, bgColor: string): L.DivIcon {
  return L.divIcon({
    className: 'weathergpt-route-pin',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bgColor};color:#fff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.35);">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

export const RouteMap: React.FC<RouteMapProps> = ({
  data,
  temperatureUnit = 'celsius',
  precipitationUnit = 'mm',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !data.waypoints.length) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(el, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const routeCoords: L.LatLngExpression[] =
      data.path_coordinates && data.path_coordinates.length >= 2
        ? data.path_coordinates.map(([lat, lon]) => [lat, lon])
        : data.waypoints.map((w) => [w.latitude, w.longitude]);

    // Halo stroke for contrast over satellite/street labels
    L.polyline(routeCoords, {
      color: '#ffffff',
      weight: 8,
      opacity: 0.85,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    const mainLine = L.polyline(routeCoords, {
      color: '#3563f0',
      weight: 4.5,
      opacity: 0.92,
      lineCap: 'round',
      lineJoin: 'round',
      dashArray: data.route_source === 'osrm_road_network' ? undefined : '8 8',
    }).addTo(map);

    data.waypoints.forEach((wp, idx) => {
      const isOrigin = idx === 0;
      const isDest = idx === data.waypoints.length - 1;
      const tempF = formatTemperature(wp.temperature, temperatureUnit);
      const rainF = formatPrecipitation(wp.precipitation, precipitationUnit);
      const windF = formatWindSpeed(wp.wind_speed, temperatureUnit);

      const popupHtml = `
        <div style="font-family:Inter,system-ui,sans-serif;min-width:170px;line-height:1.45;">
          <div style="font-weight:700;font-size:12px;color:#0f172a;margin-bottom:2px;">${escapeHtml(wp.name)}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:6px;">${wp.distance_km.toFixed(1)} km · ETA +${wp.eta_mins} min</div>
          <div style="font-size:11px;color:#1e293b;">
            Temp: <strong>${wp.temperature == null ? '—' : `${tempF.value}°${tempF.unit}`}</strong> ·
            Rain: <strong>${wp.precipitation == null ? '—' : `${rainF.value} ${rainF.unit}/h`}</strong> ·
            Wind: <strong>${wp.wind_speed == null ? '—' : `${windF.value} ${windF.unit}`}</strong>
          </div>
          ${wp.hazard ? `<div style="margin-top:6px;padding:2px 6px;border-radius:6px;background:#fee2e2;color:#b91c1c;font-size:10px;font-weight:600;">${escapeHtml(wp.hazard)}</div>` : ''}
        </div>
      `;

      if (isOrigin) {
        L.marker([wp.latitude, wp.longitude], { icon: createPinIcon('A', '#10b981') })
          .bindPopup(popupHtml)
          .addTo(map);
      } else if (isDest) {
        L.marker([wp.latitude, wp.longitude], { icon: createPinIcon('B', '#e11d48') })
          .bindPopup(popupHtml)
          .addTo(map);
      } else {
        L.circleMarker([wp.latitude, wp.longitude], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: wp.hazard ? '#ef4444' : '#3563f0',
          fillOpacity: 0.95,
        })
          .bindPopup(popupHtml)
          .addTo(map);
      }
    });

    const bounds = mainLine.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [data, temperatureUnit, precipitationUnit]);

  const isOsrm = data.route_source === 'osrm_road_network';

  return (
    <Card
      title="Interactive Corridor Map"
      subtitle={`${data.origin} → ${data.destination} · Click any marker along the corridor for live waypoint weather`}
      headerAction={
        <Badge variant={isOsrm ? 'risk-low' : 'info'} size="sm">
          <MapPin className="w-3 h-3 mr-1" />
          {isOsrm ? 'OSRM Road Geometry' : 'Estimated Corridor'}
        </Badge>
      }
    >
      <div
        ref={containerRef}
        className="w-full h-72 sm:h-80 rounded-xl overflow-hidden border border-border-subtle z-0"
        aria-label={`Interactive route map from ${data.origin} to ${data.destination}`}
      />
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-2xs text-text-muted">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" /> Origin (A)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#3563f0] inline-block" /> Waypoint
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 inline-block" /> Weather Hazard
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600 inline-block" /> Destination (B)
          </span>
        </div>
        <span>Base tiles: OpenStreetMap · Road routing: {isOsrm ? 'OSRM Driving Graph' : 'Circuity Fallback'}</span>
      </div>
    </Card>
  );
};
