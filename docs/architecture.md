# WeatherGPT Architecture & System Design

```mermaid
graph TD
    subgraph Telemetry & Data Sources
        OM[Open-Meteo APIs<br/>Forecast / ERA5 / AQI / Ensemble] --> WX[WeatherService<br/>HTTPX Pool + TTL Cache]
        BTS[US BTS PREZIP + OpenFlights<br/>Colab Flight Training Pipeline] --> ML_DIR[ml/artifacts/<br/>Tracked JSON + SHAP Arrays]
    end

    subgraph Forecasting & Physics Engines
        WX --> ML_INF[XGBoost Point / NWP Blend<br/>Quantiles + Split Conformal]
        ML_DIR --> ML_INF
        ML_INF --> SHAP_EXP[TreeSHAP Explainability<br/>ml/artifacts/shap_background.npy]
        WX --> MICRO[22-Zone Hypsometric Downscaling<br/>& Monte Carlo Flood Twin]
        WX --> ROUTE[Route Shield & Departure Planner<br/>Circuity 1.40x/1.20x + AASHTO Braking]
        WX --> FLIGHT[Flight Cancellation Engine<br/>XGBoost + Isotonic + ICAO Rules]
        ML_DIR --> FLIGHT
    end

    subgraph Persistence & Verification
        CROWD[(SQLite Stores<br/>Crowd Reports · Alert History · Forecast Log · Push)]
        PG[(Optional PostgreSQL)]
        MICRO <--> CROWD
        ML_INF --> CROWD
        WX --> CROWD
    end

    subgraph Conversational Intelligence
        WX & ROUTE & FLIGHT --> RAG[Grounded Intent & Entity Router]
        RAG --> LLM[Optional Groq Llama 3.3 / Gemini Flash<br/>+ Multi-Turn History]
    end

    subgraph Delivery & Client
        ML_INF & SHAP_EXP & MICRO & ROUTE & FLIGHT & RAG & CROWD --> API[FastAPI Backend /api/*]
        API --> REACT[React 18 + TypeScript + Vite 5<br/>React Query · Zod · Recharts]
    end
```

## Core Subsystems

### 1. Telemetry Ingestion & Storage
- **Live & Historical Sources**: Queries Open-Meteo Forecast, Historical Archive (ERA5/ERA5-Land), Air Quality (`PM2.5`/`PM10`/`US AQI`), and Geocoding endpoints with shared async HTTPX connection pooling and TTL caching.
- **Resilient Persistence**: Uses local SQLite databases (`backend/crowd_data/`) for citizen flood reports, alert episode logs, Web Push subscriptions, and hourly `T+24h` forecast verification, with PostgreSQL optional.

### 2. Weather ML, Quantiles & Explainability
- **Multi-Horizon Models**: XGBoost point regressors (`T+1h`, `T+6h`, `T+24h`), an NWP-corrected `T+24h` residual model blended with persistence, 5 quantile boosters (`q10`–`q90`), and a `T+24h` binary rain classifier stored in `ml/artifacts/`.
- **Uncertainty & XAI**: Raw `[P10, P90]` intervals are expanded with finite-sample Split Conformal margins; `shap.TreeExplainer` computes exact local Shapley attributions paired with live observed values.

### 3. Mobility, Urban Hydrology & Aviation Safety
- **Route Rain Shield & Departure Planner (`departure.py`, `weather.py`)**: Shares a road-network circuity multiplier (`1.40x` urban, `1.20x` highway) and realistic door-to-door traffic speeds across corridor sampling and 15-minute departure scanning, alongside AASHTO stopping-distance physics explained in everyday terms.
- **22-Zone Microclimates & Flood Twin (`flood_twin.py`)**: Deduplicates coordinates across Bengaluru zones, simulates stormwater ponding (`p10`/`p50`/`p90` depth), and assimilates crowdsourced reports (`dry`, `raining`, `heavy_rain`, `waterlogged`).
- **Flight Cancellation Predictor (`flight_predictor.py`)**: Evaluates 29 airport-agnostic physical weather & cyclical features at origin departure and scheduled arrival UTC hours using the Colab-trained XGBoost classifier calibrated via pure-JSON isotonic knots, paired with ICAO minimums and global geocoding.

### 4. Grounded Chat & React Client
- **Chat Engine (`rag_service.py`, `ChatMarkdown.tsx`)**: Resolves commute raincoat, aviation disruption, outdoor activity, and city-comparison intents directly from live telemetry before optional Groq/Gemini synthesis, rendering headings, lists, and comparison matrices cleanly.
- **Frontend (`frontend/src/`)**: Built in TypeScript + React 18 + Tailwind + React Query + Zod, displaying live Open-Meteo loading indicators and full metric conversions (`°C`/`°F`, `mm`/`inch`).
