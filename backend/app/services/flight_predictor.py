"""
Aviation Flight Cancellation Prediction & Airport Meteorology Service.

Provides:
- Curated Indian + global major airport registry with Open-Meteo geocoding fallback
- Live hourly aviation weather ingestion (visibility, CAPE, wind gusts, dew-point spread,
  low cloud ceiling, precipitation, pressure drop) from Open-Meteo Forecast API
- Shared 29-feature causal matrix aligned 1:1 with Flight_Cancellation_Prediction_Colab.ipynb
- Automatic loading of Colab-trained XGBoost + pure-JSON Isotonic Calibrator + TreeSHAP
  artifacts from ml/artifacts/ when available (returns ml_model_available=False cleanly
  without inventing fake ML numbers when artifacts have not been trained yet)
- Transparent ICAO/DGCA meteorological hazard scoring grounded strictly in live telemetry
"""

from __future__ import annotations

import asyncio
import json
import math
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import numpy as np

from app.core.config import get_settings
from app.services.llm_text import strip_reasoning
from app.services.weather import WeatherService

settings = get_settings()

ARTIFACTS_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../../ml/artifacts")
)

# 29 airport-agnostic physical aviation features — must match Flight_Cancellation_Prediction_Colab.ipynb
FLIGHT_FEATURE_NAMES: list[str] = [
    "orig_temp_c", "orig_dewpoint_spread_c", "orig_humidity_pct", "orig_precip_mm",
    "orig_wind_speed_kmh", "orig_wind_gusts_kmh", "orig_gust_factor_kmh",
    "orig_cloud_low_pct", "orig_visibility_m", "orig_cape_jkg", "orig_pressure_hpa",
    "orig_pressure_drop_3h_hpa", "orig_precip_roll_6h_mm",
    "dest_temp_c", "dest_dewpoint_spread_c", "dest_humidity_pct", "dest_precip_mm",
    "dest_wind_speed_kmh", "dest_wind_gusts_kmh", "dest_gust_factor_kmh",
    "dest_cloud_low_pct", "dest_visibility_m", "dest_cape_jkg", "dest_pressure_drop_3h_hpa",
    "route_distance_km", "dep_hour_sin", "dep_hour_cos", "month_sin", "month_cos",
]

AIRPORTS_REGISTRY: dict[str, dict[str, Any]] = {
    "BLR": {"iata": "BLR", "name": "Kempegowda Int'l", "city": "Bengaluru", "country": "India", "lat": 13.1986, "lon": 77.7066, "tz": "Asia/Kolkata"},
    "DEL": {"iata": "DEL", "name": "Indira Gandhi Int'l", "city": "New Delhi", "country": "India", "lat": 28.5562, "lon": 77.1000, "tz": "Asia/Kolkata"},
    "BOM": {"iata": "BOM", "name": "Chhatrapati Shivaji Maharaj Int'l", "city": "Mumbai", "country": "India", "lat": 19.0896, "lon": 72.8656, "tz": "Asia/Kolkata"},
    "HYD": {"iata": "HYD", "name": "Rajiv Gandhi Int'l", "city": "Hyderabad", "country": "India", "lat": 17.2403, "lon": 78.4294, "tz": "Asia/Kolkata"},
    "MAA": {"iata": "MAA", "name": "Chennai Int'l", "city": "Chennai", "country": "India", "lat": 12.9941, "lon": 80.1709, "tz": "Asia/Kolkata"},
    "CCU": {"iata": "CCU", "name": "Netaji Subhas Chandra Bose Int'l", "city": "Kolkata", "country": "India", "lat": 22.6547, "lon": 88.4467, "tz": "Asia/Kolkata"},
    "COK": {"iata": "COK", "name": "Cochin Int'l", "city": "Kochi", "country": "India", "lat": 10.1520, "lon": 76.4019, "tz": "Asia/Kolkata"},
    "GOX": {"iata": "GOX", "name": "Manohar Int'l (Mopa)", "city": "Goa", "country": "India", "lat": 15.7317, "lon": 73.8686, "tz": "Asia/Kolkata"},
    "PNQ": {"iata": "PNQ", "name": "Pune Airport", "city": "Pune", "country": "India", "lat": 18.5821, "lon": 73.9197, "tz": "Asia/Kolkata"},
    "AMD": {"iata": "AMD", "name": "Sardar Vallabhbhai Patel Int'l", "city": "Ahmedabad", "country": "India", "lat": 23.0772, "lon": 72.6347, "tz": "Asia/Kolkata"},
    "DXB": {"iata": "DXB", "name": "Dubai Int'l", "city": "Dubai", "country": "UAE", "lat": 25.2532, "lon": 55.3657, "tz": "Asia/Dubai"},
    "SIN": {"iata": "SIN", "name": "Singapore Changi", "city": "Singapore", "country": "Singapore", "lat": 1.3644, "lon": 103.9915, "tz": "Asia/Singapore"},
    "LHR": {"iata": "LHR", "name": "London Heathrow", "city": "London", "country": "United Kingdom", "lat": 51.4700, "lon": -0.4543, "tz": "Europe/London"},
    "ORD": {"iata": "ORD", "name": "Chicago O'Hare Int'l", "city": "Chicago", "country": "United States", "lat": 41.9742, "lon": -87.9073, "tz": "America/Chicago"},
    "JFK": {"iata": "JFK", "name": "John F. Kennedy Int'l", "city": "New York", "country": "United States", "lat": 40.6413, "lon": -73.7781, "tz": "America/New_York"},
    "ATL": {"iata": "ATL", "name": "Hartsfield-Jackson Atlanta", "city": "Atlanta", "country": "United States", "lat": 33.6407, "lon": -84.4277, "tz": "America/New_York"},
    "DFW": {"iata": "DFW", "name": "Dallas/Fort Worth Int'l", "city": "Dallas", "country": "United States", "lat": 32.8998, "lon": -97.0403, "tz": "America/Chicago"},
    "DEN": {"iata": "DEN", "name": "Denver Int'l", "city": "Denver", "country": "United States", "lat": 39.8561, "lon": -104.6737, "tz": "America/Denver"},
    "SFO": {"iata": "SFO", "name": "San Francisco Int'l", "city": "San Francisco", "country": "United States", "lat": 37.6213, "lon": -122.3790, "tz": "America/Los_Angeles"},
    "LAX": {"iata": "LAX", "name": "Los Angeles Int'l", "city": "Los Angeles", "country": "United States", "lat": 33.9416, "lon": -118.4085, "tz": "America/Los_Angeles"},
}

CITY_ALIAS_TO_IATA: dict[str, str] = {
    "bengaluru": "BLR", "bangalore": "BLR",
    "delhi": "DEL", "new delhi": "DEL",
    "mumbai": "BOM", "bombay": "BOM",
    "hyderabad": "HYD",
    "chennai": "MAA", "madras": "MAA",
    "kolkata": "CCU", "calcutta": "CCU",
    "kochi": "COK", "cochin": "COK",
    "goa": "GOX",
    "pune": "PNQ",
    "ahmedabad": "AMD",
    "dubai": "DXB",
    "singapore": "SIN",
    "london": "LHR",
    "chicago": "ORD",
    "new york": "JFK", "nyc": "JFK",
    "atlanta": "ATL",
    "dallas": "DFW",
    "denver": "DEN",
    "san francisco": "SFO",
    "los angeles": "LAX",
}

FEATURE_DESCRIPTIONS: dict[str, tuple[str, str]] = {
    "orig_visibility_m": ("Origin Runway Visibility", "Horizontal runway visual range controlling CAT-I/II/III ILS approaches."),
    "dest_visibility_m": ("Destination Runway Visibility", "Arrival runway visual range controlling landing minimums."),
    "orig_wind_gusts_kmh": ("Origin Wind Gusts", "Peak departure crosswind/headwind gust velocity."),
    "dest_wind_gusts_kmh": ("Destination Wind Gusts", "Peak arrival crosswind gusts affecting touchdown safety."),
    "orig_cape_jkg": ("Origin Convective Energy (CAPE)", "Atmospheric buoyant instability driving departure thunderstorms and wind shear."),
    "dest_cape_jkg": ("Destination Convective Energy (CAPE)", "Arrival thunderstorm updraft and microburst potential."),
    "orig_dewpoint_spread_c": ("Origin Fog Margin (Temp - Dew Point)", "Small spread (< 1.5°C) signals saturated air and radiation fog formation."),
    "dest_dewpoint_spread_c": ("Destination Fog Margin (Temp - Dew Point)", "Small spread indicates dense arrival fog or mist risk."),
    "orig_cloud_low_pct": ("Origin Low Cloud Ceiling", "Low-altitude (< 2 km) overcast ceiling restricting VFR/IFR climbs."),
    "dest_cloud_low_pct": ("Destination Low Cloud Ceiling", "Low ceiling restricting final approach minimums."),
    "orig_precip_mm": ("Origin Active Precipitation", "Runway rain rate affecting braking traction and hail risk."),
    "dest_precip_mm": ("Destination Active Precipitation", "Arrival precipitation rate and wet-runway hold potential."),
    "orig_precip_roll_6h_mm": ("Origin 6h Antecedent Rain", "Sustained pre-departure precipitation driving ATC ground delays."),
    "orig_pressure_drop_3h_hpa": ("Origin 3h Pressure Drop", "Rapid barometric fall indicating approaching squall lines or fronts."),
    "dest_pressure_drop_3h_hpa": ("Destination 3h Pressure Drop", "Arrival frontal pressure fall signaling shifting weather."),
    "orig_gust_factor_kmh": ("Origin Gust Spread", "Difference between peak gusts and sustained wind indicating low-level turbulence."),
    "dest_gust_factor_kmh": ("Destination Gust Spread", "Approach turbulence and wind-shear severity indicator."),
    "orig_temp_c": ("Origin Air Temperature", "Surface air temperature affecting air density, takeoff performance, and freezing level."),
    "dest_temp_c": ("Destination Air Temperature", "Arrival temperature near runway influencing density altitude and icing regime."),
    "orig_humidity_pct": ("Origin Relative Humidity", "Near-surface moisture availability increasing fog and low stratus risk."),
    "dest_humidity_pct": ("Destination Relative Humidity", "Arrival boundary-layer moisture affecting fog and visibility drops."),
    "orig_pressure_hpa": ("Origin Barometric Pressure", "Low synoptic pressure troughs signal active storms and frontal disruption."),
    "route_distance_km": ("Great-Circle Route Distance", "Flight block length and exposure to en-route/arrival delays."),
    "dep_hour_sin": ("Time-of-Day Diurnal Phase", "Hourly departure bank congestion and convective afternoon/morning peaks."),
    "dep_hour_cos": ("Day/Night Departure Cycle", "Overnight fog cooling vs daytime thunderstorm cycle at departure."),
    "month_sin": ("Seasonal Weather Cycle (Spring/Autumn)", "Seasonal storm-track progression along the corridor."),
    "month_cos": ("Seasonal Winter/Summer Regime", "Peak winter icing/fog vs summer monsoon/convective disruption regime."),
}

_aviation_wx_cache: dict[str, tuple[float, dict[str, dict[str, float]]]] = {}
_flight_ml_cache: dict[str, Any] | None = None


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two coordinates in kilometers."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def estimate_flight_hours(distance_km: float) -> float:
    """Realistic jet block-time estimate (taxi/climb overhead + ~780 km/h cruise)."""
    return max(0.75, round(0.45 + distance_km / 780.0, 2))


def reset_flight_ml_cache() -> None:
    """Clear cached ML artifacts (useful for tests or hot-reloading newly trained Colab files)."""
    global _flight_ml_cache
    _flight_ml_cache = None


def load_flight_ml_artifacts() -> dict[str, Any] | None:
    """
    Lazily load Colab-trained flight cancellation XGBoost model, isotonic calibration curve,
    and TreeSHAP explainer if exported to ml/artifacts/. Never invents artifacts if missing.
    """
    global _flight_ml_cache
    if _flight_ml_cache is not None:
        return _flight_ml_cache

    model_path = os.path.join(ARTIFACTS_DIR, "flight_cancellation_xgb.json")
    meta_path = os.path.join(ARTIFACTS_DIR, "flight_model_meta.json")
    bg_path = os.path.join(ARTIFACTS_DIR, "flight_shap_background.npy")

    if not (os.path.exists(model_path) and os.path.exists(meta_path)):
        return None

    try:
        import shap
        import xgboost as xgb

        with open(meta_path, "r", encoding="utf-8") as f:
            meta = json.load(f)

        model = xgb.XGBClassifier()
        model.load_model(model_path)

        explainer = None
        if os.path.exists(bg_path):
            bg = np.load(bg_path)
            explainer = shap.TreeExplainer(model, data=bg, model_output="probability")

        _flight_ml_cache = {
            "model": model,
            "meta": meta,
            "feature_names": meta.get("feature_names", FLIGHT_FEATURE_NAMES),
            "explainer": explainer,
        }
        return _flight_ml_cache
    except Exception as exc:
        print(f"Warning: Failed to load flight ML artifacts: {exc}")
        return None


def apply_isotonic_calibration(raw_prob: float, meta: dict[str, Any]) -> float:
    """Interpolate validated isotonic calibration knots stored as pure JSON."""
    cal = meta.get("isotonic_calibration", {})
    xs = cal.get("x_thresholds")
    ys = cal.get("y_values")
    if xs and ys and len(xs) == len(ys):
        return float(np.interp(raw_prob, xs, ys))
    return float(raw_prob)


_opensky_cache: dict[str, tuple[float, dict[str, Any]]] = {}

MAX_FLIGHT_BOOKING_DAYS = 45


def _is_in_us_domain(lat: float, lon: float) -> bool:
    """Approximate bounding box of the contiguous US BTS hub network."""
    return 24.0 <= lat <= 50.0 and -126.0 <= lon <= -65.0


class FlightInputError(ValueError):
    """The request itself is invalid (bad time, same airport twice): the API answers 422, not 404."""


class FlightPredictorService:
    """Orchestrates airport resolution, aviation weather retrieval, ICAO heuristics, and ML predictions."""

    def __init__(self) -> None:
        self.weather_service = WeatherService()

    async def resolve_airport(self, query: str) -> dict[str, Any]:
        """Resolve an IATA code, city alias, formatted 'City (IATA)', or free-text place name."""
        cleaned = query.strip()
        # Handle combobox values formatted like "Bengaluru (BLR)" or "New Delhi — Indira Gandhi Int'l (DEL)"
        paren_match = re.search(r"\(([A-Za-z]{3})\)", cleaned)
        if paren_match:
            code_in_paren = paren_match.group(1).upper()
            if code_in_paren in AIRPORTS_REGISTRY:
                return AIRPORTS_REGISTRY[code_in_paren]

        upper = cleaned.upper()
        if upper in AIRPORTS_REGISTRY:
            return AIRPORTS_REGISTRY[upper]

        lower = cleaned.lower()
        # Check word boundaries (longest multi-word city aliases first)
        for alias, iata in sorted(CITY_ALIAS_TO_IATA.items(), key=lambda kv: -len(kv[0])):
            if re.search(rf"\b{re.escape(alias)}\b", lower):
                return AIRPORTS_REGISTRY[iata]

        if re.fullmatch(r"[A-Z]{3}", cleaned):
            # An upper-case 3-letter query is an airport code. Geocoding it matches
            # unrelated places (e.g. "XXX" -> a town in Germany), so reject it instead.
            raise ValueError(
                f"Unknown airport code '{cleaned}'. Try the city name instead (e.g. 'Jaipur')."
            )

        matches = await self.weather_service.geocode(cleaned, count=1)
        if not matches and "," in cleaned:
            # Open-Meteo /search expects city name without trailing state/country after comma
            city_only = cleaned.split(",")[0].strip()
            if city_only:
                matches = await self.weather_service.geocode(city_only, count=1)
        if not matches:
            raise ValueError(f"Airport or place '{query}' could not be geocoded.")
        m = matches[0]
        raw_city = str(m["name"])
        alpha = "".join(ch for ch in raw_city if ch.isalpha())
        code = alpha[:3].upper() if len(alpha) >= 3 else "LOC"
        return {
            "iata": code,
            "name": f"{raw_city} Area",
            "city": raw_city,
            "country": m.get("country", ""),
            "lat": float(m["latitude"]),
            "lon": float(m["longitude"]),
            "tz": m.get("timezone") or "UTC",
        }

    _AVIATION_HOURLY_FIELDS = [
        "temperature_2m",
        "dew_point_2m",
        "relative_humidity_2m",
        "precipitation",
        "precipitation_probability",
        "wind_speed_10m",
        "wind_gusts_10m",
        "cloud_cover_low",
        "surface_pressure",
        "visibility",
        "cape",
        "weather_code",
    ]

    @staticmethod
    def _parse_hourly_grid(hourly: dict[str, Any], shift_days: int = 0) -> dict[str, dict[str, float]]:
        """Parse Open-Meteo hourly arrays into a UTC-hour-keyed aviation feature dictionary."""
        times = hourly.get("time", [])
        grid: dict[str, dict[str, float]] = {}
        delta = timedelta(days=shift_days) if shift_days else None

        for i, t_str in enumerate(times):
            def _val(key: str, default: float) -> float:
                arr = hourly.get(key) or []
                v = arr[i] if i < len(arr) else None
                return float(v) if v is not None else default

            temp = _val("temperature_2m", 20.0)
            dew = _val("dew_point_2m", temp - 4.0)
            wspd = _val("wind_speed_10m", 10.0)
            wgust = _val("wind_gusts_10m", wspd)
            pres = _val("surface_pressure", 1013.0)
            precip = _val("precipitation", 0.0)

            prev_pres = pres
            if i >= 3:
                arr_p = hourly.get("surface_pressure") or []
                if arr_p[i - 3] is not None:
                    prev_pres = float(arr_p[i - 3])

            roll_rain = 0.0
            arr_pr = hourly.get("precipitation") or []
            for k in range(max(0, i - 6), i):
                if k < len(arr_pr) and arr_pr[k] is not None:
                    roll_rain += float(arr_pr[k])

            iso_hr = t_str if len(t_str) == 16 else t_str[:16]
            if delta is not None:
                iso_hr = (datetime.fromisoformat(iso_hr) + delta).strftime("%Y-%m-%dT%H:00")

            grid[iso_hr] = {
                "temperature_2m": temp,
                "dew_point_2m": dew,
                "dewpoint_spread_c": max(0.0, temp - dew),
                "relative_humidity_2m": _val("relative_humidity_2m", 60.0),
                "precipitation": precip,
                "precipitation_probability": _val("precipitation_probability", 0.0),
                "wind_speed_10m": wspd,
                "wind_gusts_10m": wgust,
                "gust_factor_kmh": max(0.0, wgust - wspd),
                "cloud_cover_low": max(0.0, min(100.0, _val("cloud_cover_low", 0.0))),
                "surface_pressure": pres,
                "pressure_drop_3h_hpa": round(pres - prev_pres, 2),
                "precip_roll_6h_mm": round(roll_rain, 2),
                "visibility": max(0.0, min(50000.0, _val("visibility", 24000.0))),
                "cape": max(0.0, min(6000.0, _val("cape", 0.0))),
                "weather_code": _val("weather_code", 0.0),
            }
        return grid

    async def fetch_aviation_hourly_grid(self, lat: float, lon: float) -> dict[str, dict[str, float]]:
        """
        Fetch up to 16 days (past 24h + next 16 days UTC) of Open-Meteo aviation meteorology
        for an airport coordinate with 15-minute TTL caching.
        """
        cache_key = f"avwx16:{round(lat, 3)}:{round(lon, 3)}"
        now = time.time()
        if cache_key in _aviation_wx_cache:
            c_ts, c_val = _aviation_wx_cache[cache_key]
            if now - c_ts < 900:
                return c_val

        params = {
            "latitude": lat,
            "longitude": lon,
            "hourly": self._AVIATION_HOURLY_FIELDS,
            "past_days": 1,
            "forecast_days": 16,
            "timezone": "UTC",
        }
        client = WeatherService.get_http_client()
        resp = await client.get(f"{settings.OPEN_METEO_BASE_URL}/forecast", params=params)
        resp.raise_for_status()
        WeatherService._api_calls_count += 1
        grid = self._parse_hourly_grid(resp.json().get("hourly", {}))
        _aviation_wx_cache[cache_key] = (now, grid)
        return grid

    async def fetch_aviation_long_range_grid(
        self, lat: float, lon: float, target_dep_utc: datetime
    ) -> dict[str, dict[str, float]]:
        """
        For flight planning 16–45 days out (past the 16-day deterministic NWP limit),
        fetch prior-year Open-Meteo Historical Forecast weather for the same calendar week
        and map timestamps forward onto the target departure window.
        """
        ref_center = target_dep_utc - timedelta(days=365)
        start_d = (ref_center - timedelta(days=3)).strftime("%Y-%m-%d")
        end_d = (ref_center + timedelta(days=6)).strftime("%Y-%m-%d")
        cache_key = f"avlr:{round(lat, 3)}:{round(lon, 3)}:{start_d}"
        now = time.time()
        if cache_key in _aviation_wx_cache:
            c_ts, c_val = _aviation_wx_cache[cache_key]
            if now - c_ts < 3600:
                return c_val

        params = {
            "latitude": lat,
            "longitude": lon,
            "start_date": start_d,
            "end_date": end_d,
            "hourly": self._AVIATION_HOURLY_FIELDS,
            "timezone": "UTC",
        }
        client = WeatherService.get_http_client()
        resp = await client.get("https://historical-forecast-api.open-meteo.com/v1/forecast", params=params)
        resp.raise_for_status()
        WeatherService._api_calls_count += 1
        grid = self._parse_hourly_grid(resp.json().get("hourly", {}), shift_days=365)
        _aviation_wx_cache[cache_key] = (now, grid)
        return grid

    @staticmethod
    def _grid_span(grid: dict[str, dict[str, float]]) -> tuple[datetime, datetime]:
        """First and last hour (naive UTC) covered by an aviation weather grid."""
        if not grid:
            raise ValueError("Empty aviation telemetry grid returned from Open-Meteo.")
        keys = sorted(grid.keys())
        return datetime.fromisoformat(keys[0]), datetime.fromisoformat(keys[-1])

    @staticmethod
    def _nearest_hour_wx(grid: dict[str, dict[str, float]], target_dt: datetime) -> dict[str, float]:
        key = target_dt.strftime("%Y-%m-%dT%H:00")
        if key in grid:
            return grid[key]
        if not grid:
            raise ValueError("Empty aviation telemetry grid returned from Open-Meteo.")
        # Nearest timestamp fallback if target sits just outside range
        keys_sorted = sorted(grid.keys())
        return grid[keys_sorted[0]] if key < keys_sorted[0] else grid[keys_sorted[-1]]

    @staticmethod
    def build_feature_dict(
        ow: dict[str, float],
        dw: dict[str, float],
        distance_km: float,
        dep_dt: datetime,
    ) -> dict[str, float]:
        """Construct the exact 29 airport-agnostic aviation features shared with Colab training."""
        hr = dep_dt.hour
        mo = dep_dt.month
        return {
            "orig_temp_c": ow["temperature_2m"],
            "orig_dewpoint_spread_c": ow["dewpoint_spread_c"],
            "orig_humidity_pct": ow["relative_humidity_2m"],
            "orig_precip_mm": ow["precipitation"],
            "orig_wind_speed_kmh": ow["wind_speed_10m"],
            "orig_wind_gusts_kmh": ow["wind_gusts_10m"],
            "orig_gust_factor_kmh": ow["gust_factor_kmh"],
            "orig_cloud_low_pct": ow["cloud_cover_low"],
            "orig_visibility_m": ow["visibility"],
            "orig_cape_jkg": ow["cape"],
            "orig_pressure_hpa": ow["surface_pressure"],
            "orig_pressure_drop_3h_hpa": ow["pressure_drop_3h_hpa"],
            "orig_precip_roll_6h_mm": ow["precip_roll_6h_mm"],
            "dest_temp_c": dw["temperature_2m"],
            "dest_dewpoint_spread_c": dw["dewpoint_spread_c"],
            "dest_humidity_pct": dw["relative_humidity_2m"],
            "dest_precip_mm": dw["precipitation"],
            "dest_wind_speed_kmh": dw["wind_speed_10m"],
            "dest_wind_gusts_kmh": dw["wind_gusts_10m"],
            "dest_gust_factor_kmh": dw["gust_factor_kmh"],
            "dest_cloud_low_pct": dw["cloud_cover_low"],
            "dest_visibility_m": dw["visibility"],
            "dest_cape_jkg": dw["cape"],
            "dest_pressure_drop_3h_hpa": dw["pressure_drop_3h_hpa"],
            "route_distance_km": round(distance_km, 2),
            "dep_hour_sin": math.sin(2.0 * math.pi * hr / 24.0),
            "dep_hour_cos": math.cos(2.0 * math.pi * hr / 24.0),
            "month_sin": math.sin(2.0 * math.pi * mo / 12.0),
            "month_cos": math.cos(2.0 * math.pi * mo / 12.0),
        }

    @staticmethod
    def evaluate_icao_rules(
        ow: dict[str, float],
        dw: dict[str, float],
        orig_label: str,
        dest_label: str,
    ) -> dict[str, Any]:
        """Compute physical ICAO/DGCA aerodrome weather hazard index strictly from Open-Meteo hourly variables."""
        score = 3.0  # Baseline operational disruption floor (~3%)
        hazards: list[str] = []
        worst_cat = "VFR"

        for tag, wx in ((orig_label, ow), (dest_label, dw)):
            vis = wx["visibility"]
            gust = wx["wind_gusts_10m"]
            cape = wx["cape"]
            rain = wx["precipitation"]
            rprob = wx["precipitation_probability"]
            spread = wx["dewpoint_spread_c"]
            low_c = wx["cloud_cover_low"]
            p_drop = wx["pressure_drop_3h_hpa"]

            if vis < 175:
                score += 42.0
                worst_cat = "CAT-IIIB/Hold"
                hazards.append(f"Dense Fog / Below Minima at {tag} (Vis {int(vis)}m)")
            elif vis < 350:
                score += 28.0
                if worst_cat == "VFR":
                    worst_cat = "CAT-III"
                hazards.append(f"Low Visibility CAT-III Conditions at {tag} (Vis {int(vis)}m)")
            elif vis < 800:
                score += 14.0
                if worst_cat == "VFR":
                    worst_cat = "CAT-II/I"
                hazards.append(f"Reduced Approach Visibility at {tag} (Vis {int(vis)}m)")
            elif spread <= 1.2 and low_c >= 70:
                score += 9.0
                hazards.append(f"Fog Saturation Risk at {tag} (Dew-point spread {spread:.1f}°C)")

            if gust >= 65:
                score += 34.0
                hazards.append(f"Severe Runway Crosswind Gusts at {tag} ({gust:.0f} km/h)")
            elif gust >= 45:
                score += 16.0
                hazards.append(f"Moderate Crosswind Gusts at {tag} ({gust:.0f} km/h)")

            if cape >= 2000:
                score += 22.0
                hazards.append(f"Severe Convective Thunderstorm Potential at {tag} (CAPE {int(cape)} J/kg)")
            elif cape >= 1000:
                score += 10.0
                hazards.append(f"Convective Instability / Shear at {tag} (CAPE {int(cape)} J/kg)")

            if rain >= 8.0:
                score += 18.0
                hazards.append(f"Heavy Runway Downpour at {tag} ({rain:.1f} mm/h)")
            elif rain >= 2.0 or rprob >= 70:
                score += 8.0
                hazards.append(f"Precipitation Disruption Window at {tag} ({rprob:.0f}% prob)")

            if p_drop <= -3.0:
                score += 8.0
                hazards.append(f"Rapid Barometric Drop at {tag} ({p_drop:+.1f} hPa / 3h)")

        pct = round(min(92.0, score), 1)
        level = "High" if pct >= 40.0 else "Moderate" if pct >= 20.0 else "Low"
        return {
            "method": "icao_meteorological_rules",
            "disruption_score_pct": pct,
            "risk_level": level,
            "cat_minimum_status": worst_cat,
            "hazards": hazards if hazards else ["Nominal VFR Aviation Weather"],
        }

    async def _maybe_generate_ai_briefing(
        self,
        orig: dict[str, Any],
        dest: dict[str, Any],
        dep_utc: str,
        icao: dict[str, Any],
        ml_pred: dict[str, Any] | None,
    ) -> dict[str, str] | None:
        """Optionally generate a concise grounded operational briefing using Groq or Gemini if API key is configured."""
        if not (settings.GROQ_API_KEY or settings.GEMINI_API_KEY):
            return None

        ml_line = (
            f"Calibrated XGBoost weather cancellation probability: {ml_pred['calibrated_probability_pct']}%"
            if ml_pred is not None
            else "ML model artifacts not installed; using live Open-Meteo ICAO meteorological metrics."
        )
        prompt = (
            f"Flight corridor: {orig['iata']} ({orig['city']}) -> {dest['iata']} ({dest['city']}), "
            f"Departure UTC: {dep_utc}.\n"
            f"ICAO disruption risk index: {icao['disruption_score_pct']}% ({icao['risk_level']}).\n"
            f"Hazards: {', '.join(icao['hazards'])}.\n{ml_line}\n"
            "Write a strict 2-sentence operational pilot/passenger weather advisory citing ONLY the numbers above."
        )
        # Each model is tried on its own: a timeout or error on one (including every Groq
        # model) must still let the remaining Groq and Gemini fallbacks run.
        async with httpx.AsyncClient(timeout=8.0) as client:
            groq_key = (settings.GROQ_API_KEY or "").strip()
            if groq_key:
                for model_id in dict.fromkeys([settings.GROQ_MODEL, "qwen/qwen3.8-27b", "openai/gpt-oss-120b"]):
                    try:
                        r = await client.post(
                            f"{settings.GROQ_BASE_URL}/chat/completions",
                            headers={"Authorization": f"Bearer {groq_key}"},
                            json={
                                "model": model_id,
                                "messages": [{"role": "user", "content": prompt}],
                                "temperature": 0.1,
                                "max_tokens": 260,
                            },
                        )
                        if r.status_code != 200:
                            continue
                        text = strip_reasoning(r.json()["choices"][0]["message"].get("content") or "")
                    except Exception:
                        continue
                    if text:
                        return {"provider": f"Groq ({model_id})", "summary": text}
            gemini_key = (settings.GEMINI_API_KEY or "").strip()
            if gemini_key:
                for model_id in dict.fromkeys([settings.GEMINI_MODEL, "gemini-flash-lite-latest", "gemini-3-flash-preview"]):
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={gemini_key}"
                    try:
                        r = await client.post(url, json={"contents": [{"parts": [{"text": prompt}]}]})
                        if r.status_code != 200:
                            continue
                        text = strip_reasoning(r.json()["candidates"][0]["content"]["parts"][0].get("text") or "")
                    except Exception:
                        continue
                    if text:
                        return {"provider": f"Google Gemini ({model_id})", "summary": text}
        return None

    async def get_live_airport_traffic(self, origin_query: str) -> dict[str, Any]:
        """Fetch live ADS-B radar traffic within ~70 km of the resolved origin airport via OpenSky Network."""
        airport = await self.resolve_airport(origin_query)
        lat = float(airport["lat"])
        lon = float(airport["lon"])
        cache_key = f"opensky:{airport['iata']}:{round(lat, 2)}:{round(lon, 2)}"
        now = time.time()
        if cache_key in _opensky_cache:
            c_ts, c_data = _opensky_cache[cache_key]
            if now - c_ts < 120:
                return c_data

        params = {
            "lamin": round(lat - 0.65, 4),
            "lomin": round(lon - 0.65, 4),
            "lamax": round(lat + 0.65, 4),
            "lomax": round(lon + 0.65, 4),
        }
        try:
            async with httpx.AsyncClient(timeout=4.5) as client:
                resp = await client.get("https://opensky-network.org/api/states/all", params=params)
                if resp.status_code == 200:
                    payload = resp.json()
                    raw_states = payload.get("states") or []
                    aircraft = []
                    for s in raw_states:
                        if not isinstance(s, list) or len(s) < 11:
                            continue
                        callsign = (s[1] or "").strip()
                        s_lon, s_lat = s[5], s[6]
                        if not callsign or s_lat is None or s_lon is None:
                            continue
                        dist_km = round(haversine_km(lat, lon, float(s_lat), float(s_lon)), 1)
                        alt_m = s[7] if s[7] is not None else s[13]
                        vel_kmh = round(float(s[9]) * 3.6) if s[9] is not None else None
                        aircraft.append({
                            "icao24": s[0],
                            "callsign": callsign,
                            "origin_country": s[2] or "Unknown",
                            "on_ground": bool(s[8]),
                            "altitude_m": round(float(alt_m)) if alt_m is not None else None,
                            "velocity_kmh": vel_kmh,
                            "heading_deg": round(float(s[10])) if s[10] is not None else None,
                            "distance_from_airport_km": dist_km,
                        })
                    aircraft.sort(key=lambda a: (a["on_ground"], a["distance_from_airport_km"]))
                    out = {
                        "status": "success",
                        "airport": airport,
                        "source": "OpenSky Network Live ADS-B Radar",
                        "available": True,
                        "captured_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "aircraft_count": len(aircraft),
                        "aircraft": aircraft[:15],
                        "note": "Real-time unauthenticated ADS-B transponders within ~70 km of the origin airport. Commercial airline timetables require external carrier lookup.",
                    }
                    _opensky_cache[cache_key] = (now, out)
                    return out
        except Exception:
            pass

        return {
            "status": "success",
            "airport": airport,
            "source": "OpenSky Network Live ADS-B Radar",
            "available": False,
            "captured_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "aircraft_count": 0,
            "aircraft": [],
            "note": "OpenSky public ADS-B feed is temporarily rate-limited or unreachable; try refreshing in a moment.",
        }

    async def predict_flight(
        self,
        origin_query: str,
        dest_query: str,
        departure_time_iso: str | None = None,
    ) -> dict[str, Any]:
        """Run end-to-end aviation weather telemetry fetch, ML prediction (if available), ICAO rules, and 7-day timeline scan."""
        orig, dest = await asyncio.gather(
            self.resolve_airport(origin_query),
            self.resolve_airport(dest_query),
        )
        distance_km = haversine_km(orig["lat"], orig["lon"], dest["lat"], dest["lon"])
        if distance_km < 1.0:
            raise FlightInputError(
                f"Origin and destination both resolve to {orig['iata']} ({orig['city']}); pick two different airports."
            )
        flight_hrs = estimate_flight_hours(distance_km)

        selected_dep: datetime | None = None
        if departure_time_iso:
            try:
                parsed = datetime.fromisoformat(departure_time_iso.strip().replace("Z", "+00:00"))
            except ValueError:
                raise FlightInputError(
                    f"departure_time '{departure_time_iso}' is not an ISO 8601 timestamp (e.g. 2026-12-01T05:30:00Z)."
                ) from None
            if parsed.tzinfo is not None:
                parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
            # Keep the minutes: zones such as India (UTC+5:30) put whole local hours on :30 UTC,
            # and flooring to the UTC hour shifted the user's chosen time by 30 minutes.
            selected_dep = parsed.replace(second=0, microsecond=0)

        now_utc = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0, tzinfo=None)
        max_allowed = now_utc + timedelta(days=MAX_FLIGHT_BOOKING_DAYS, hours=23)

        def _arrival(dep_dt: datetime) -> datetime:
            return dep_dt + timedelta(minutes=int(round(flight_hrs * 60)))

        if selected_dep is not None:
            if selected_dep.replace(minute=0) < now_utc or _arrival(selected_dep) > max_allowed:
                raise FlightInputError(
                    f"departure_time must be between now ({now_utc.strftime('%Y-%m-%d %H:00')} UTC) "
                    f"and {MAX_FLIGHT_BOOKING_DAYS} days ahead ({max_allowed.strftime('%Y-%m-%d %H:00')} UTC)."
                )

        orig_grid, dest_grid = await asyncio.gather(
            self.fetch_aviation_hourly_grid(orig["lat"], orig["lon"]),
            self.fetch_aviation_hourly_grid(dest["lat"], dest["lon"]),
        )
        orig_first, orig_last = self._grid_span(orig_grid)
        dest_first, dest_last = self._grid_span(dest_grid)

        def _covered(dep_dt: datetime, arr_dt: datetime, o_f: datetime, o_l: datetime, d_f: datetime, d_l: datetime) -> bool:
            """True when both ends of the flight fall on hours the active telemetry grid covers."""
            dep_hr = dep_dt.replace(minute=0)
            arr_hr = arr_dt.replace(minute=0)
            return max(now_utc, o_f) <= dep_hr <= o_l and d_f <= arr_hr <= d_l

        horizon_mode = "nwp_16d_forecast"
        horizon_note = "Evaluated against live 16-day Open-Meteo hourly aviation forecast."

        if selected_dep is None:
            selected_dep = now_utc + timedelta(hours=3)
        elif not _covered(selected_dep, _arrival(selected_dep), orig_first, orig_last, dest_first, dest_last):
            # Days 16–45: deterministic hourly NWP spans up to 16 days, so switch cleanly to prior-year analog
            if _arrival(selected_dep) > dest_last:
                orig_grid, dest_grid = await asyncio.gather(
                    self.fetch_aviation_long_range_grid(orig["lat"], orig["lon"], selected_dep),
                    self.fetch_aviation_long_range_grid(dest["lat"], dest["lon"], selected_dep),
                )
                orig_first, orig_last = self._grid_span(orig_grid)
                dest_first, dest_last = self._grid_span(dest_grid)
                horizon_mode = "long_range_climatology_analog"
                horizon_note = (
                    "Extended planning (>15 days): deterministic hourly weather forecasts extend 16 days ahead, "
                    "so this departure uses prior-year Open-Meteo historical hourly weather for the exact same calendar week."
                )
            if not _covered(selected_dep, _arrival(selected_dep), orig_first, orig_last, dest_first, dest_last):
                latest = min(orig_last, dest_last - timedelta(minutes=int(round(flight_hrs * 60))))
                raise FlightInputError(
                    "departure_time falls outside the available forecast coverage "
                    f"({now_utc.strftime('%Y-%m-%d %H:00')} to {latest.strftime('%Y-%m-%d %H:00')} UTC)."
                )

        artifacts = load_flight_ml_artifacts()
        ml_available = artifacts is not None

        def _score_slot(dep_dt: datetime) -> dict[str, Any]:
            arr_dt = _arrival(dep_dt)
            ow = self._nearest_hour_wx(orig_grid, dep_dt)
            dw = self._nearest_hour_wx(dest_grid, arr_dt)
            icao = self.evaluate_icao_rules(ow, dw, orig["iata"], dest["iata"])
            feat_dict = self.build_feature_dict(ow, dw, distance_km, dep_dt)

            ml_out = None
            if artifacts is not None:
                fnames = artifacts["feature_names"]
                vec = np.array([[float(feat_dict[c]) for c in fnames]], dtype=np.float32)
                raw_prob = float(artifacts["model"].predict_proba(vec)[0][1])
                cal_prob = apply_isotonic_calibration(raw_prob, artifacts["meta"])
                ml_out = {
                    "raw_probability": round(raw_prob, 5),
                    "calibrated_probability_pct": round(cal_prob * 100.0, 2),
                    "vec": vec,
                }
            return {
                "dep_dt": dep_dt,
                "arr_dt": arr_dt,
                "ow": ow,
                "dw": dw,
                "icao": icao,
                "feat_dict": feat_dict,
                "ml_out": ml_out,
            }

        # Scan 48 x 3h slots: anchored near now for near-term flights, or centered around selected_dep for further dates
        sel = _score_slot(selected_dep)
        timeline: list[dict[str, Any]] = []
        if selected_dep > now_utc + timedelta(days=4):
            slot_start = max(now_utc + timedelta(hours=1), selected_dep.replace(minute=0) - timedelta(days=2))
        else:
            slot_start = now_utc + timedelta(hours=1)
        for step in range(48):
            dt_slot = slot_start + timedelta(hours=step * 3)
            if not _covered(dt_slot, _arrival(dt_slot), orig_first, orig_last, dest_first, dest_last):
                # Past the forecast's last hour: skip rather than reuse edge-hour weather.
                continue
            ev = _score_slot(dt_slot)
            timeline.append({
                "departure_utc": ev["dep_dt"].strftime("%Y-%m-%dT%H:%M:00Z"),
                "arrival_utc": ev["arr_dt"].strftime("%Y-%m-%dT%H:%M:00Z"),
                "ml_probability_pct": ev["ml_out"]["calibrated_probability_pct"] if ev["ml_out"] else None,
                "icao_risk_pct": ev["icao"]["disruption_score_pct"],
                "risk_level": ev["icao"]["risk_level"],
                "primary_hazard": ev["icao"]["hazards"][0],
                "orig_visibility_m": int(ev["ow"]["visibility"]),
                "dest_visibility_m": int(ev["dw"]["visibility"]),
                "orig_gusts_kmh": round(ev["ow"]["wind_gusts_10m"], 1),
                "dest_gusts_kmh": round(ev["dw"]["wind_gusts_10m"], 1),
                "orig_cape_jkg": round(ev["ow"]["cape"], 0),
                "dest_cape_jkg": round(ev["dw"]["cape"], 0),
            })

        if not timeline:
            raise RuntimeError("Forecast window too short to score any departure slot.")
        sort_key = (lambda item: item["ml_probability_pct"]) if ml_available else (lambda item: item["icao_risk_pct"])
        best_slot = min(timeline, key=sort_key)
        worst_slot = max(timeline, key=sort_key)

        ml_prediction_detail = None
        if artifacts is not None and sel["ml_out"] is not None:
            shap_drivers: list[dict[str, Any]] = []
            if artifacts.get("explainer") is not None:
                sv = artifacts["explainer"].shap_values(sel["ml_out"]["vec"])
                if isinstance(sv, list):
                    sv = sv[1]
                sv_row = np.asarray(sv)[0]
                fnames = artifacts["feature_names"]
                for idx, fname in enumerate(fnames):
                    val = float(sv_row[idx])
                    if abs(val) < 0.0005:
                        continue
                    title, desc = FEATURE_DESCRIPTIONS.get(
                        fname, (fname.replace("_", " ").title(), f"Meteorological input {fname}")
                    )
                    shap_drivers.append({
                        "feature": fname,
                        "display_name": title,
                        "description": desc,
                        "feature_value": round(float(sel["feat_dict"][fname]), 2),
                        "shap_value": round(val, 5),
                        "direction": "increases_risk" if val >= 0 else "reduces_risk",
                    })
                shap_drivers.sort(key=lambda d: abs(d["shap_value"]), reverse=True)

            in_us_domain = _is_in_us_domain(orig["lat"], orig["lon"]) and _is_in_us_domain(dest["lat"], dest["lon"])
            meta = artifacts["meta"]
            ml_prediction_detail = {
                "model_name": meta.get("active_cross_platform_model", "XGBoost Classifier"),
                "benchmark_winner": meta.get("benchmark_winner", "XGBoost"),
                "calibrated_probability_pct": sel["ml_out"]["calibrated_probability_pct"],
                "raw_score": sel["ml_out"]["raw_probability"],
                "in_training_domain": in_us_domain,
                "domain_note": (
                    "Both airports lie within the US BTS historical training network."
                    if in_us_domain
                    else "Out-of-domain airport transfer: weather features are airport-agnostic, while BTS cancellation base rates come from US domestic hubs."
                ),
                "shap_drivers": shap_drivers[:8],
            }

        ai_brief = await self._maybe_generate_ai_briefing(
            orig, dest,
            sel["dep_dt"].strftime("%Y-%m-%dT%H:%M:00Z"),
            sel["icao"],
            ml_prediction_detail,
        )

        return {
            "status": "success",
            "ml_model_available": ml_available,
            "prediction_mode": "trained_ml" if ml_available else "icao_meteorological_rules",
            "horizon_mode": horizon_mode,
            "horizon_note": horizon_note,
            "ml_setup_notice": (
                None
                if ml_available
                else "Colab ML classifier artifacts not yet present in ml/artifacts/. Displaying live Open-Meteo ICAO meteorological disruption assessment. Run ml/notebooks/Flight_Cancellation_Prediction_Colab.ipynb in Google Colab and extract the generated zip into ml/artifacts/ to enable ML probability & TreeSHAP attribution."
            ),
            "flight": {
                "origin": orig,
                "destination": dest,
                "distance_km": round(distance_km, 1),
                "estimated_flight_hours": flight_hrs,
                "departure_utc": sel["dep_dt"].strftime("%Y-%m-%dT%H:%M:00Z"),
                "arrival_utc": sel["arr_dt"].strftime("%Y-%m-%dT%H:%M:00Z"),
            },
            "selected_slot": {
                "origin_weather": sel["ow"],
                "destination_weather": sel["dw"],
                "icao_assessment": sel["icao"],
                "ml_prediction": ml_prediction_detail,
            },
            "ai_advisory": ai_brief,
            "best_departure_slot": best_slot,
            "highest_risk_slot": worst_slot,
            "timeline": timeline,
        }
