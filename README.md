# WeatherGPT

> **Hyper-Local Meteorological Intelligence, Uncertainty Quantification, Flood Risk & Aviation Disruption Platform**  
> *MSc Artificial Intelligence & Machine Learning Capstone Project (System Project Development — SPD)*

[![Backend Tests](https://img.shields.io/badge/pytest-113%20tests-emerald)](backend/tests/)
[![ML Framework](https://img.shields.io/badge/ML-XGBoost%203.2%20%2B%20TreeSHAP-blue)](ml/artifacts/)
[![Frontend](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TS%20%2B%20Vite%205-indigo)](frontend/)
[![License](https://img.shields.io/badge/License-MIT-gray.svg)](LICENSE)

---

## 1. What WeatherGPT Does

Standard weather apps report deterministic macro-grid numbers that miss microclimate gradients, forecast uncertainty, commuter braking/drainage hazards, and airport cancellation risk. **WeatherGPT** pairs live Open-Meteo numerical telemetry with calibrated Machine Learning, physical risk modeling, and TreeSHAP explainability:

1. **Multi-Horizon ML Temperature & Rain Forecasting ([`ml/train.py`](ml/train.py))**: Trained on **26,208** hourly ERA5/ERA5-Land observations for Bengaluru with 24-hour chronological embargo purge gaps. Serves point forecasts (`T+1h`, `T+6h`, `T+24h` persistence-blended and NWP bias-corrected), non-parametric quantiles (`P10`/`P50`/`P90`), Split Conformal **80% prediction intervals**, and `T+24h` precipitation probabilities.
2. **Real-Time TreeSHAP Explainability (`/explainability`)**: Decomposes individual predictions into additive Shapley contributions alongside live observed input values (`Feature · Observed`).
3. **22-Zone Bengaluru Microclimates & Monte Carlo Flood Digital Twin (`/microclimates`, `/flood-twin`)**: Lapse-rate hypsometric downscaling ($\Gamma = +0.0065^\circ\text{C}/\text{m}$), basin drainage simulation with empirical rainfall uncertainty and citizen crowd-report assimilation, and localized stormwater flood warnings.
4. **Route Rain Shield & Best Time to Leave (`/route`)**: Multi-modal commute analysis (Two-wheeler, Auto/Cab, Car, Walking) with urban (`1.40x`) / intercity (`1.20x`) road-network circuity distance estimates, realistic traffic speeds, 15-minute departure window scanning (`/api/forecast/route/departures`), and plain-language wet-road braking guidance (`26.0 m` dry → `37.4 m` wet at `45 km/h` + collapsible AASHTO assumptions).
5. **Flight Cancellation AI Predictor (`/flights`)**: Combines Colab-trained XGBoost + pure-JSON Isotonic calibration + TreeSHAP explanations (`flight_cancellation_xgb.json`) with ICAO/DGCA runway visibility, crosswind gusts, CAPE, dew-point fog spread, and 6-day 3-hourly risk timelines. Accepts both IATA airport codes and free-text city/place names worldwide via live geocoding.
6. **Grounded Conversational Assistant (`/chat`)**: Structured markdown & responsive table UI ([`ChatMarkdown.tsx`](frontend/src/components/chat/ChatMarkdown.tsx)) backed by specialized deterministic telemetry engines (commute raincoat, flight disruption, outdoor exercise, location comparison) and optional Groq/Gemini LLM synthesis.
7. **Live Forecast Verification, Push Alerts & Operations (`/alerts`, `/admin`, `/settings`)**: Automated SQLite forecast verification against realized Open-Meteo observations, Web Push alert subscriptions (optional `pywebpush`), persistent Open-Meteo ingestion status screens, and full `°C`/`°F` and `mm`/`inch` unit conversion.

---

## 2. Technical Stack

| Subsystem | Components & Versions |
| :--- | :--- |
| **Telemetry & Data Sources** | Open-Meteo Forecast, Historical Archive (ERA5), Air Quality & Ensemble APIs; US BTS PREZIP + OpenFlights (flight training) |
| **Machine Learning** | Python 3.12, XGBoost 3.2.0 (`3.4.1` Colab export compatible), scikit-learn 1.5.2, SHAP 0.50.0, PyTorch (Colab Residual MLP), CatBoost, LightGBM |
| **Backend & Persistence** | FastAPI 0.115.0, Uvicorn 0.30.6, Pydantic v2, HTTPX 0.27.2, SQLAlchemy 2.0.35 (SQLite stores + optional PostgreSQL) |
| **Frontend & UI/UX** | React 18.2, TypeScript 5.4, Vite 5.1, Tailwind CSS 3.4, TanStack Query 5, Zod 4, Recharts 2.12, Lucide Icons |
| **Testing** | Pytest 8.3.3 (`113` backend tests), Vitest 1.4 (`2` test files / `3` frontend component tests), Chrome DevTools E2E verified |

---

## 3. Repository Structure & Team Artifacts

```
WeatherGPT/
├── backend/
│   ├── app/
│   │   ├── api/                     # admin, alerts, chat, flight, flood, forecast, notifications, settings
│   │   ├── core/                    # config (pydantic-settings), database, push helpers
│   │   ├── services/                # weather, departure, flight_predictor, flood_twin, rag_service, risk_engine, verification
│   │   └── main.py                  # FastAPI app & lifespan background jobs
│   ├── tests/                       # Pytest integration, scientific validation, flood twin, flight & RAG tests
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/              # admin/, chat/ (ChatMarkdown), common/, dashboard/, flight/ (FlightLocationInput), layout/, route/, ui/
│   │   ├── hooks/                   # React Query hooks (useWeather.ts)
│   │   ├── lib/                     # API client + Zod schemas, severity & unit helpers
│   │   ├── pages/                   # Landing, Dashboard, Explainability, Alerts, Route, Microclimates, FloodTwin, Flights, Chat, Benchmarks, Settings, Admin
│   │   └── types/                   # TypeScript interfaces
│   └── package.json
├── ml/
│   ├── artifacts/                   # TRACKED production models & JSON benchmarks (not gitignored for teammates)
│   ├── notebooks/                   # WeatherGPT ML comparison & Flight_Cancellation_Prediction_Colab.ipynb
│   ├── fetch_data.py                # Historical Bengaluru weather fetcher
│   └── train.py                     # Leakage-free training, quantile calibration & SHAP pipeline
├── docs/                            # architecture.md, api.md, evaluation.md, mobile_app_feasibility_study.md
├── flight_artifacts_for_weathergpt.zip  # Preserved Colab export bundle for teammate reproducibility
└── README.md
```

> **Note for Teammates (Models & Zip Bundle):** All serialized model weights, calibration files, TreeSHAP background arrays in [`ml/artifacts/`](ml/artifacts/), and the Colab archive [`flight_artifacts_for_weathergpt.zip`](flight_artifacts_for_weathergpt.zip) are kept un-ignored in the repository so teammates can run live inference (`T+24h` forecasting, TreeSHAP, and Flight Cancellation AI) immediately without retraining. See [`ml/models/README.md`](ml/models/README.md) for inventory details.

---

## 4. Empirical Evaluation Summary

### Weather Forecasting (Bengaluru ERA5 Holdout — `3,932` Test Hours)

| Model Architecture | MAE (`+1h`) | MAE (`+6h`) | MAE (`+24h`) | RMSE (`+24h`) | Brier (Rain) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Persistence Baseline | 0.82 °C | 4.03 °C | 0.75 °C | 1.07 °C | — |
| Climatological Baseline | 1.56 °C | 1.56 °C | 1.55 °C | 1.94 °C | 0.158 |
| **XGBoost Point Regressor** | **0.36 °C** | **0.80 °C** | 0.74 °C *(blended)* / **0.70 °C** *(NWP-corrected)* | 1.01 °C / **0.938 °C** | **0.123** *(ROC-AUC 0.837)* |
| **XGBoost Quantile (`P50`)** | — | — | 0.74 °C | 1.00 °C | — |

- **Conformal 80% Uncertainty Calibration:** Raw `[P10, P90]` achieves `72.9%` coverage (`2.18 °C` width); Split Conformal calibration reaches **`82.1%`** coverage (`2.60 °C` width), and NWP-centered intervals reach `81.8%` on test rows with NWP history.

### Flight Cancellation Prediction (US BTS + Open-Meteo Historical Forecast — `88,258` Held-Out Flights)

| Architecture / Baseline | PR-AUC ↑ | ROC-AUC ↑ | Brier ↓ | Recall @ 5% FPR ↑ |
| :--- | :---: | :---: | :---: | :---: |
| **PyTorch Residual MLP** *(Colab Winner)* | **0.0406** | **0.7885** | **0.00313** | **34.55%** |
| **XGBoost + Isotonic** *(Exported Runtime Model)* | 0.0392 | 0.7581 | 0.00314 | 31.30% |
| CatBoost | 0.0255 | 0.7767 | 0.00315 | 31.71% |
| HistGradientBoosting | 0.0172 | 0.7289 | 0.00319 | 28.46% |
| Climatology Baseline (Train Base Rate) | 0.0061 | 0.7284 | 0.00309 | 0.00% |
| ICAO Physical Heuristic Rules | 0.0039 | 0.5859 | 0.00584 | 6.10% |

See [`docs/evaluation.md`](docs/evaluation.md) for complete protocol details across both benchmarks.

---

## 5. Quick Start & Commands

```bash
# 1. Install backend dependencies (includes optional pywebpush for Web Push notifications)
pip install -r backend/requirements.txt

# 2. Run the FastAPI backend (port 8000, Swagger UI at http://localhost:8000/docs)
cd backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# 3. In a second terminal, run the React/Vite frontend (port 5173)
cd frontend
npm install
npm run dev
```

### Automated Tests & Builds

```bash
# Backend pytest suite (run from repository root so relative ml/artifacts/ test paths resolve)
PYTHONPATH=backend pytest backend/tests -v

# Frontend TypeScript check, production build & Vitest unit tests
cd frontend && npm run build && npm test
```

*(Note: Web Push VAPID tests in `backend/tests/test_push_notifications.py` require `pywebpush` / `py_vapid` from `backend/requirements.txt`. Open-ended LLM chat beyond the deterministic engines uses optional `GROQ_API_KEY` or `GEMINI_API_KEY` in `backend/.env`; PostgreSQL `DATABASE_URL` is optional thanks to built-in SQLite persistence.)*

---

## 6. Further Documentation

- [`docs/architecture.md`](docs/architecture.md) — End-to-end system diagram and subsystem design
- [`docs/api.md`](docs/api.md) — REST endpoints (`/api/forecast/*`, `/api/flood/*`, `/api/flight/*`, `/api/chat/`, `/api/alerts/`, `/api/admin/*`)
- [`docs/evaluation.md`](docs/evaluation.md) — Leakage-free evaluation methodology, weather ML & flight ML metrics
- [`docs/mobile_app_feasibility_study.md`](docs/mobile_app_feasibility_study.md) — Mobile conversion feasibility analysis
- [`ml/notebooks/README.md`](ml/notebooks/README.md) & [`ml/models/README.md`](ml/models/README.md) — Notebook workflows and serialized model artifact inventory
