# ML Notebooks

Production and benchmark Jupyter notebooks for WeatherGPT exploratory data analysis, leak-free feature engineering, multi-horizon point & quantile regression, probabilistic precipitation classification, TreeSHAP explainability, and aviation weather cancellation prediction.

## Active Notebooks

- **`WeatherGPT_ML_Pipeline_and_Model_Comparison.ipynb`**: End-to-end weather ML pipeline reproducing Bengaluru production models alongside competing benchmark architectures (Ridge, HistGradientBoosting, Random Forest, Extra Trees, MLP, PyTorch Multi-Horizon LSTM) under 24-hour chronological embargo evaluation.
- **`Flight_Cancellation_Prediction_Colab.ipynb`**: Google Colab multi-architecture training & comparison pipeline (`Logistic Regression`, `Random Forest`, `Extra Trees`, `HistGradientBoosting`, `XGBoost`, `LightGBM`, `CatBoost`, `PyTorch Residual MLP` + Climatology & ICAO baselines) trained on **684,575** US BTS flights (`2023-12`, `2024-01`, `2024-07`, `2024-08`) joined with Open-Meteo Historical Forecast aviation telemetry (`76,800` airport-hours).
  - Exports cross-platform artifacts into `flight_artifacts_for_weathergpt.zip`, which has been extracted into [`ml/artifacts/`](../artifacts/) and kept tracked alongside the root zip for teammates.
  - Latest Colab run leaderboard: **PyTorch Residual MLP** (`PR-AUC 0.0406`, `ROC-AUC 0.7885`, `Recall@5%FPR 34.55%`) and exported **XGBoost + Isotonic** (`PR-AUC 0.0392`, `ROC-AUC 0.7581`, `Recall@5%FPR 31.30%`), outperforming Climatology (`PR-AUC 0.0061`) and ICAO rules (`PR-AUC 0.0039`).
