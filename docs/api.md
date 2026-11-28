# WeatherGPT REST API Reference

All endpoints are served by FastAPI (`backend/app/main.py`), running locally at `http://127.0.0.1:8000` with auto-generated Swagger UI at `/docs` and OpenAPI JSON at `/openapi.json`. The Vite dev server proxies `/api/*` requests during local development.

## System

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Basic service health payload |
| `GET` | `/` | Root service metadata and `/docs` pointer |

## Forecast, Physics & ML (`/api/forecast`)

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/forecast/bundle?lat=&lon=&hours=` | Combined current telemetry, hourly interval ribbon, and daily summary |
| `GET` | `/api/forecast/current?lat=&lon=` | Live Open-Meteo current observations with TTL caching |
| `GET` | `/api/forecast/hourly?lat=&lon=&hours=` | Hourly forecast with calibrated `[P10, P90]` interval bounds & ECMWF ensemble spread |
| `GET` | `/api/forecast/daily?lat=&lon=&days=` | Multi-day daily temperature & precipitation outlook |
| `GET` | `/api/forecast/geocode?query=&count=` | Place & Bengaluru microclimate geocoder (`Open-Meteo Geocoding` + curated aliases) |
| `GET` | `/api/forecast/ml-prediction?lat=&lon=` | Live `T+24h` point/NWP-blended prediction, raw quantiles, and Split Conformal 80% interval |
| `GET` | `/api/forecast/explain?lat=&lon=` | Real-time TreeSHAP attributions + observed feature values (`XGBoost Point T+24h`) |
| `GET` | `/api/forecast/route?origin=&destination=&steps=&transit_mode=` | Multi-modal commute corridor with road-circuity distance (`1.40x`/`1.20x`), traffic speeds, waypoints, and AASHTO stopping metrics |
| `GET` | `/api/forecast/route/departures?origin=&destination=&transit_mode=&window_hours=` | Scans 15-minute departure slots over the next `window_hours` along road-adjusted corridor duration to pick the driest departure |
| `GET` | `/api/forecast/aqi?lat=&lon=` | Live Open-Meteo Air Quality (`US AQI`, `PM2.5`, `PM10`, `NO2`, `O3`) |
| `GET` | `/api/forecast/bangalore/microclimates` | 22 coordinate-deduplicated Bengaluru zones with lapse-rate downscaled temperatures |
| `GET` | `/api/forecast/benchmarks` | Weather model benchmark metrics, quantile calibration curve & feature ablation results from `ml/artifacts/benchmark_results.json` (`503` if absent) |

## Flight Cancellation Predictor (`/api/flight`)

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/flight/airports` | Curated Indian & global hub airports for fast lookup |
| `GET` | `/api/flight/predict?origin=&destination=&departure_time=` | Evaluates flight disruption using IATA codes or free-text city/place names; returns calibrated XGBoost + Isotonic probability & TreeSHAP drivers when `ml/artifacts/flight_*` files exist, alongside ICAO runway rules and a 48-slot (6-day, 3-hourly) timeline |
| `GET` | `/api/flight/benchmarks` | Multi-model leaderboard and global SHAP importances from `ml/artifacts/flight_benchmark_results.json` (`503` if Colab artifacts are absent) |

## Urban Flood Digital Twin (`/api/flood`)

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/flood/twin?hours=&scenario_mm=` | Monte Carlo stormwater simulation across 22 unique Bengaluru zones with optional cloudburst stress testing and crowd-report assimilation |
| `GET` | `/api/flood/reports` | Recent citizen road-weather & waterlogging reports stored in SQLite |
| `POST` | `/api/flood/reports` | Submit a crowdsourced `dry`, `raining`, `heavy_rain`, or `waterlogged` report (by `zone_id` or coordinates, rate-limited) |

## Conversational RAG (`/api/chat`)

| Method | Path | Description |
| :--- | :--- | :--- |
| `POST` | `/api/chat/` | Accepts `message`, optional conversation `history`, and active `location`; routes commute raincoat, flight risk, outdoor exercise, and city comparison queries through grounded engines with optional Groq/Gemini LLM synthesis |

## Alerts & Push Notifications (`/api/alerts`, `/api/notifications`)

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/alerts/?lat=&lon=` | Multi-hazard risk scoring & activity suitability indices (`running`, `commuting`, `aviation_drone`, `hiking`) |
| `GET` | `/api/alerts/history?lat=&lon=&days=` | Persistent multi-day alert episode log (SQLite) |
| `GET` | `/api/notifications/vapid-public-key` | Public VAPID key for browser push alerts (requires `pywebpush`) |
| `POST` | `/api/notifications/subscribe` · `unsubscribe` · `status` · `test` | Web Push subscription management |

## Settings & Operations (`/api/settings`, `/api/admin`)

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` / `POST` | `/api/settings/` | Read/update unit preferences (`celsius`/`fahrenheit`, `mm`/`inch`), active activity, and saved locations |
| `GET` | `/api/admin/metrics` | Model artifact status, Open-Meteo reachability, SQLite vs optional PostgreSQL state, and cache telemetry |
| `GET` | `/api/admin/verification?days=` | Live `T+24h` forecast accuracy leaderboard (`MAE`, `RMSE`, `Bias`, rain `Brier Score`) scored against elapsed Open-Meteo actuals |
