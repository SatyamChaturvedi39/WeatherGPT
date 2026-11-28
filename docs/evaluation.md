# WeatherGPT ML Evaluation Protocol & Empirical Benchmarks

All evaluation metrics below come directly from serialized experiment outputs in [`ml/artifacts/benchmark_results.json`](../ml/artifacts/benchmark_results.json) and [`ml/artifacts/flight_benchmark_results.json`](../ml/artifacts/flight_benchmark_results.json). Backends fail with HTTP `503` if benchmark files are missing rather than serving synthetic fallback scores.

---

## 1. Weather Forecasting Benchmark (Bengaluru ERA5 Reanalysis)

### Protocol & Data Split
- **Location & Period**: Bengaluru (`12.9716°N, 77.5946°E`), `2021-01-03` to `2023-12-30` (`26,280` raw hourly observations).
- **Split Hygiene**: Strict chronological split with two **24-hour embargo/purge gaps** (`48` rows purged) after lag-feature filtering (`72` rows dropped) → **`18,321` Train / `3,907` Val / `3,932` Test** (`26,160` assigned).
- **Zero-Leakage Baselines**: Global and seasonal-diurnal precipitation baselines compute prevalence strictly from training labels.

### Temperature Forecasting (`3,932` Held-Out Test Hours)

| Model Architecture | MAE (`T+1h`) | MAE (`T+6h`) | MAE (`T+24h`) | RMSE (`T+24h`) | Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Persistence Baseline** ($y_{t+h} = y_t$) | 0.82 °C | 4.03 °C | 0.75 °C | 1.07 °C | Strong diurnal periodicity at `T+24h` |
| **Climatological Mean Baseline** | 1.56 °C | 1.56 °C | 1.55 °C | 1.94 °C | Training diurnal climatology |
| **XGBoost Point Regressor** *(standalone)* | **0.36 °C** | **0.80 °C** | 0.82 °C | 1.07 °C | +56.3% (`+1h`) / +80.2% (`+6h`) MAE gain vs persistence |
| **XGBoost `T+24h` Blended** ($w=0.55$) | — | — | 0.74 °C | 1.01 °C | Used when day-ahead NWP history is unavailable |
| **XGBoost `T+24h` NWP-Corrected** | — | — | **0.70 °C** | **0.938 °C** | +7.0% vs persistence (`0.753 °C`) across `3,884` test hours with NWP |
| **XGBoost Quantile (`P50` Median)** | — | — | 0.74 °C | 1.00 °C | Pinball loss `q50 = 0.367 °C` |

### Uncertainty Calibration & Precipitation Occurrence (`T+24h`)
- **80% Prediction Interval `[P10, P90]`**:
  - Raw Quantile Regression: **`72.9%`** empirical coverage, mean width **`2.18 °C`** (pinball losses: `q10 = 0.183`, `q50 = 0.367`, `q90 = 0.167`).
  - Split Conformal Calibration ($k = 3127 / 3907$, margin `+0.21 °C`): **`82.1%`** coverage, mean width **`2.60 °C`**.
  - NWP-Centered Conformal Interval (margin `1.18 °C`): **`81.8%`** empirical test coverage.
- **Rain Classification (`rain >= 0.1 mm` at `T+24h`)**:
  - Global Climatology Brier: `0.158` | Seasonal-Diurnal Climatology Brier: `0.152` (`ROC-AUC 0.788`).
  - **XGBoost Classifier**: **`0.123` Brier Score** (`22.5%` reduction vs global climatology, `19.3%` vs seasonal), **`0.837` ROC-AUC**.
- *Host Windows Limitation*: Local PyTorch LSTM comparison in `ml/train.py` remained excluded on Windows hosts hitting `torch/lib/c10.dll` WinError 1114; full DL comparisons are executed on Linux/Colab.

---

## 2. Flight Cancellation AI Benchmark (US BTS + Open-Meteo)

### Protocol & Data Split
- **Sources**: US BTS Reporting Carrier On-Time Performance archives (`2023-12`, `2024-01`, `2024-07`, `2024-08`; `2,371,303` raw flights) across the **25 busiest US hubs**, joined at DST-safe departure and scheduled arrival UTC hours with Open-Meteo Historical Forecast (`76,800` airport-hours, `0` visibility NaNs).
- **Target**: Binary weather-caused cancellation (`Cancelled == 1 & CancellationCode == 'B'`, `6,620` positives across `684,575` clean flights).
- **Split Hygiene**: Within-season chronological split with 24-hour embargo purge gaps (`21,474` purged) → **`482,109` Train** (`0.884%` pos) / **`92,734` Val** (`2.183%` pos) / **`88,258` Test** (`0.279%` pos).
- **Probability Calibration**: Every trained model is calibrated strictly on the validation split via `IsotonicRegression`, exported as pure-JSON knots for version-safe runtime inference.

### Model Leaderboard (`88,258` Held-Out Test Flights)

| Model Architecture | PR-AUC ↑ | ROC-AUC ↑ | Brier ↓ | Brier Skill vs Clim. | Recall @ 5% FPR ↑ |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **PyTorch Residual MLP** *(Benchmark Winner)* | **0.0406** | **0.7885** | **0.00313** | -1.51% | **34.55%** |
| **XGBoost + Isotonic** *(Deployed Cross-Platform)* | 0.0392 | 0.7581 | 0.00314 | -1.57% | 31.30% |
| CatBoost | 0.0255 | 0.7767 | 0.00315 | -2.03% | 31.71% |
| HistGradientBoosting | 0.0172 | 0.7289 | 0.00319 | -3.19% | 28.46% |
| Extra Trees | 0.0131 | 0.7279 | 0.00320 | -3.53% | 34.15% |
| Logistic Regression | 0.0113 | 0.6958 | 0.00326 | -5.67% | 26.83% |
| Random Forest | 0.0112 | 0.7584 | 0.00320 | -3.63% | 16.26% |
| Climatology Baseline (Train Base Rate) | 0.0061 | 0.7284 | 0.00309 | 0.00% | 0.00% |
| LightGBM | 0.0053 | 0.6823 | 0.00351 | -13.62% | 7.32% |
| ICAO Physical Heuristic Rules | 0.0039 | 0.5859 | 0.00584 | -89.05% | 6.10% |

*Interpretation note*: Trained models improve rare-event discrimination (**6.4x–6.7x PR-AUC** and **31.3%–34.6% recall at 5% FPR** vs `0%` Climatology / `6.1%` ICAO rules). `Brier Skill` is slightly negative (`-1.5%`) solely because the chronological validation slice experienced a `2.18%` weather-cancellation storm rate compared to `0.28%` in the quieter held-out test window.
