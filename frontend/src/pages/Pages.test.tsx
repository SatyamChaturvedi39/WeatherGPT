import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RoutePage } from './RoutePage';
import { FlightPredictorPage } from './FlightPredictorPage';
import { api } from '../lib/api';

// Polyfill ResizeObserver for Recharts ResponsiveContainer in jsdom
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: typeof MockResizeObserver }).ResizeObserver = MockResizeObserver;

// Lightweight Leaflet mock so RouteMap mounts cleanly inside jsdom
vi.mock('leaflet', () => {
  const chain = () => {
    const obj: Record<string, unknown> = {
      addTo: () => obj,
      bindPopup: () => obj,
      getBounds: () => ({ isValid: () => true }),
    };
    return obj;
  };
  const mapObj = {
    fitBounds: vi.fn(),
    remove: vi.fn(),
  };
  return {
    default: {
      map: vi.fn(() => mapObj),
      tileLayer: vi.fn(chain),
      polyline: vi.fn(chain),
      marker: vi.fn(chain),
      circleMarker: vi.fn(chain),
      divIcon: vi.fn(() => ({})),
    },
  };
});

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('RoutePage & FlightPredictorPage critical UX', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('RoutePage formats >60 min ETA cleanly, shows OSRM badge, and renders interactive map container', async () => {
    vi.spyOn(api, 'getRoute').mockResolvedValue({
      origin: 'Koramangala, India',
      destination: 'Nandi Hills, India',
      transit_type: 'Inter-City Highway Corridor',
      transit_mode: '🛵 Two-Wheeler / Scooter',
      total_distance_km: 71.3,
      route_source: 'osrm_road_network',
      path_coordinates: [
        [12.9352, 77.6245],
        [13.15, 77.64],
        [13.3702, 77.6835],
      ],
      estimated_drive_mins: 111,
      estimated_drive_hours: 1.85,
      safety_score: 100,
      safety_status: 'Optimal Transit Corridor',
      raincoat_needed: false,
      raincoat_advisory: 'Dry corridor.',
      stopping_distance_penalty_pct: 0,
      mode_guidance: 'Normal riding.',
      active_hazards: [],
      waypoints: [
        { step: 1, name: 'Koramangala', latitude: 12.9352, longitude: 77.6245, distance_km: 0, temperature: 24, precipitation: 0, wind_speed: 8, weather_code: 1, hazard: null, eta_mins: 0 },
        { step: 2, name: 'Nandi Hills', latitude: 13.3702, longitude: 77.6835, distance_km: 71.3, temperature: 19, precipitation: 0, wind_speed: 12, weather_code: 2, hazard: null, eta_mins: 111 },
      ],
    });
    vi.spyOn(api, 'getRouteDepartures').mockResolvedValue({
      origin: 'Koramangala, India',
      destination: 'Nandi Hills, India',
      transit_mode: 'two_wheeler',
      distance_km: 71.3,
      trip_minutes: 111,
      timezone: 'Asia/Kolkata',
      utc_offset_seconds: 19800,
      slots: [
        { depart_ts: 1796000000, arrive_ts: 1796006660, max_rain_probability: 5, max_rain_mm_h: 0, wet: false },
      ],
      best: { depart_ts: 1796000000, arrive_ts: 1796006660, max_rain_probability: 5, max_rain_mm_h: 0, wet: false },
      leave_now: { depart_ts: 1796000000, arrive_ts: 1796006660, max_rain_probability: 5, max_rain_mm_h: 0, wet: false },
      method: 'OSRM road corridor',
    });

    renderWithQuery(<RoutePage />);

    await waitFor(() => {
      expect(screen.getByText('71.3')).toBeInTheDocument();
      expect(screen.getByText('1h 51m')).toBeInTheDocument();
      expect(screen.getByText('OSRM Road Geometry')).toBeInTheDocument();
      expect(screen.getByLabelText(/Interactive route map from/i)).toBeInTheDocument();
    });
  });

  it('FlightPredictorPage prefills explicit departure date/time and renders departure windows board + live ADS-B radar', async () => {
    vi.spyOn(api, 'getFlightAirports').mockResolvedValue([
      { iata: 'BLR', name: "Kempegowda Int'l", city: 'Bengaluru', country: 'India', lat: 13.1986, lon: 77.7066, tz: 'Asia/Kolkata' },
      { iata: 'DEL', name: "Indira Gandhi Int'l", city: 'New Delhi', country: 'India', lat: 28.5562, lon: 77.1000, tz: 'Asia/Kolkata' },
    ]);
    vi.spyOn(api, 'getFlightBenchmarks').mockRejectedValue(new Error('503'));
    const predictSpy = vi.spyOn(api, 'predictFlightCancellation').mockResolvedValue({
      status: 'success',
      ml_model_available: true,
      prediction_mode: 'trained_ml',
      ml_setup_notice: null,
      flight: {
        origin: { iata: 'BLR', name: "Kempegowda Int'l", city: 'Bengaluru', country: 'India', lat: 13.1986, lon: 77.7066, tz: 'Asia/Kolkata' },
        destination: { iata: 'DEL', name: "Indira Gandhi Int'l", city: 'New Delhi', country: 'India', lat: 28.5562, lon: 77.1000, tz: 'Asia/Kolkata' },
        distance_km: 1740,
        estimated_flight_hours: 2.6,
        departure_utc: '2026-11-29T11:00:00Z',
        arrival_utc: '2026-11-29T13:36:00Z',
      },
      selected_slot: {
        origin_weather: {
          temperature_2m: 26, dew_point_2m: 14, dewpoint_spread_c: 12, relative_humidity_2m: 45,
          precipitation: 0, precipitation_probability: 5, wind_speed_10m: 14, wind_gusts_10m: 24,
          gust_factor_kmh: 10, cloud_cover_low: 10, surface_pressure: 1014, pressure_drop_3h_hpa: 0,
          precip_roll_6h_mm: 0, visibility: 20000, cape: 40, weather_code: 1,
        },
        destination_weather: {
          temperature_2m: 20, dew_point_2m: 15, dewpoint_spread_c: 5, relative_humidity_2m: 70,
          precipitation: 0, precipitation_probability: 10, wind_speed_10m: 8, wind_gusts_10m: 14,
          gust_factor_kmh: 6, cloud_cover_low: 15, surface_pressure: 1016, pressure_drop_3h_hpa: 0,
          precip_roll_6h_mm: 0, visibility: 5000, cape: 0, weather_code: 2,
        },
        icao_assessment: {
          method: 'icao_meteorological_rules',
          disruption_score_pct: 5,
          risk_level: 'Low',
          cat_minimum_status: 'VFR',
          hazards: ['Nominal VFR Aviation Weather'],
        },
        ml_prediction: {
          model_name: 'XGBoost Classifier',
          benchmark_winner: 'PyTorch Residual MLP',
          calibrated_probability_pct: 1.9,
          raw_score: 0.02,
          in_training_domain: false,
          domain_note: 'Out-of-domain note',
          shap_drivers: [],
        },
      },
      ai_advisory: { provider: 'Groq (qwen/qwen3.8-27b)', summary: 'Nominal conditions.' },
      best_departure_slot: {
        departure_utc: '2026-11-29T14:00:00Z',
        arrival_utc: '2026-11-29T16:36:00Z',
        ml_probability_pct: 1.4,
        icao_risk_pct: 4.0,
        risk_level: 'Low',
        primary_hazard: 'Nominal VFR Aviation Weather',
        orig_visibility_m: 20000,
        dest_visibility_m: 8000,
        orig_gusts_kmh: 18,
        dest_gusts_kmh: 12,
        orig_cape_jkg: 20,
        dest_cape_jkg: 0,
      },
      highest_risk_slot: {
        departure_utc: '2026-11-30T02:00:00Z',
        arrival_utc: '2026-11-30T04:36:00Z',
        ml_probability_pct: 4.5,
        icao_risk_pct: 12.0,
        risk_level: 'Low',
        primary_hazard: 'Morning Mist',
        orig_visibility_m: 6000,
        dest_visibility_m: 2500,
        orig_gusts_kmh: 15,
        dest_gusts_kmh: 18,
        orig_cape_jkg: 0,
        dest_cape_jkg: 0,
      },
      timeline: [
        {
          departure_utc: '2026-11-29T11:00:00Z',
          arrival_utc: '2026-11-29T13:36:00Z',
          ml_probability_pct: 1.9,
          icao_risk_pct: 5.0,
          risk_level: 'Low',
          primary_hazard: 'Nominal',
          orig_visibility_m: 20000,
          dest_visibility_m: 5000,
          orig_gusts_kmh: 24,
          dest_gusts_kmh: 14,
          orig_cape_jkg: 40,
          dest_cape_jkg: 0,
        },
        {
          departure_utc: '2026-11-29T14:00:00Z',
          arrival_utc: '2026-11-29T16:36:00Z',
          ml_probability_pct: 1.4,
          icao_risk_pct: 4.0,
          risk_level: 'Low',
          primary_hazard: 'Nominal',
          orig_visibility_m: 20000,
          dest_visibility_m: 8000,
          orig_gusts_kmh: 18,
          dest_gusts_kmh: 12,
          orig_cape_jkg: 20,
          dest_cape_jkg: 0,
        },
      ],
    });
    vi.spyOn(api, 'getFlightLiveTraffic').mockResolvedValue({
      status: 'success',
      airport: { iata: 'BLR', name: "Kempegowda Int'l", city: 'Bengaluru', country: 'India', lat: 13.1986, lon: 77.7066, tz: 'Asia/Kolkata' },
      source: 'OpenSky Network Live ADS-B Radar',
      available: true,
      captured_utc: '2026-11-29T09:00:00Z',
      aircraft_count: 1,
      aircraft: [
        { icao24: '8001', callsign: 'IGO412', origin_country: 'India', on_ground: false, altitude_m: 3200, velocity_kmh: 490, heading_deg: 18, distance_from_airport_km: 14.2 },
      ],
      note: 'Live ADS-B traffic.',
    });

    renderWithQuery(<FlightPredictorPage />);

    // Initial departure picker is explicitly populated (never empty!) and allows >= 1 month ahead
    const dateInput = screen.getByLabelText(/Departure Date & Local Time/i) as HTMLInputElement;
    expect(dateInput.value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(dateInput.min).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(dateInput.max).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    const diffDays = (new Date(dateInput.max).getTime() - new Date(dateInput.min).getTime()) / (24 * 3600 * 1000);
    expect(diffDays).toBeGreaterThanOrEqual(30);
    expect(predictSpy).toHaveBeenCalledWith('Bengaluru (BLR)', 'New Delhi (DEL)', expect.stringContaining('Z'));

    await waitFor(() => {
      expect(screen.getByText('Evaluated Departure Window')).toBeInTheDocument();
      expect(screen.getByText('Scheduled Departure Windows Board')).toBeInTheDocument();
      expect(screen.getByText('IGO412')).toBeInTheDocument();
    });

    // Clicking "Check Slot" inspects another window cleanly
    const checkSlotBtn = screen.getByRole('button', { name: 'Check Slot' });
    fireEvent.click(checkSlotBtn);
    await waitFor(() => {
      expect(predictSpy).toHaveBeenCalledWith('Bengaluru (BLR)', 'New Delhi (DEL)', '2026-11-29T14:00:00.000Z');
    });

    // Destination suggestions exclude the currently chosen origin airport
    const toInput = screen.getByLabelText(/To \(Place, City, or Airport Code\)/i) as HTMLInputElement;
    fireEvent.change(toInput, { target: { value: '' } });
    fireEvent.focus(toInput);
    const toList = screen.getByRole('listbox', { name: /To .* suggestions/i });
    expect(toList.textContent).not.toContain('Bengaluru (BLR)');

    // Typing the same airport manually triggers an immediate validation guard and disables submit
    fireEvent.change(toInput, { target: { value: 'BLR' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/cannot be the same/i);
    expect(screen.getByRole('button', { name: /Predict Flight/i })).toBeDisabled();
  });
});
