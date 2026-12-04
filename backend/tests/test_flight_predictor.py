"""
Tests for Flight Cancellation Prediction API, feature builder parity,
honest 503 behavior when Colab benchmarks are missing, and live ML loading when mocked.
"""

from datetime import datetime, timedelta, timezone
import json
import numpy as np
import xgboost as xgb
from fastapi.testclient import TestClient

from app.main import app
from app.services import flight_predictor
from app.services.flight_predictor import (
    FLIGHT_FEATURE_NAMES,
    FlightPredictorService,
    apply_isotonic_calibration,
)
from app.api import flight as flight_api

client = TestClient(app)


def _fake_wx_grid(
    vis: float = 12000.0, gust: float = 18.0, cape: float = 50.0, rain: float = 0.0, hours_ahead: int = 170
):
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0, tzinfo=None)
    grid = {}
    for offset in range(-6, hours_ahead):
        t = (now + __import__("datetime").timedelta(hours=offset)).strftime("%Y-%m-%dT%H:00")
        grid[t] = {
            "temperature_2m": 22.0,
            "dew_point_2m": 18.0,
            "dewpoint_spread_c": 4.0 if vis >= 1000 else 0.5,
            "relative_humidity_2m": 75.0 if vis >= 1000 else 98.0,
            "precipitation": rain,
            "precipitation_probability": 15.0 if rain == 0 else 85.0,
            "wind_speed_10m": 12.0,
            "wind_gusts_10m": gust,
            "gust_factor_kmh": max(0.0, gust - 12.0),
            "cloud_cover_low": 25.0 if vis >= 1000 else 95.0,
            "surface_pressure": 1012.0,
            "pressure_drop_3h_hpa": 0.0 if rain == 0 else -4.0,
            "precip_roll_6h_mm": rain * 2.0,
            "visibility": vis,
            "cape": cape,
            "weather_code": 0.0 if rain == 0 else 95.0,
        }
    return grid


class TestFlightPredictor:
    def test_list_airports(self):
        r = client.get("/api/flight/airports")
        assert r.status_code == 200
        data = r.json()
        iatas = {a["iata"] for a in data["airports"]}
        assert {"BLR", "DEL", "ORD", "JFK"}.issubset(iatas)

    def test_benchmarks_missing_returns_503(self, monkeypatch, tmp_path):
        monkeypatch.setattr(flight_api, "ARTIFACTS_DIR", str(tmp_path))
        r = client.get("/api/flight/benchmarks")
        assert r.status_code == 503

    def test_predict_honest_icao_fallback_without_ml_artifacts(self, monkeypatch, tmp_path):
        monkeypatch.setattr(flight_predictor, "ARTIFACTS_DIR", str(tmp_path))
        flight_predictor.reset_flight_ml_cache()

        async def fake_grid(self, lat, lon):
            # Give DEL dense CAT-III fog (200m visibility) while BLR is clear
            if abs(lat - 28.5562) < 0.2:
                return _fake_wx_grid(vis=200.0, gust=8.0, cape=0.0, rain=0.0)
            return _fake_wx_grid(vis=20000.0, gust=14.0, cape=100.0, rain=0.0)

        monkeypatch.setattr(FlightPredictorService, "fetch_aviation_hourly_grid", fake_grid)
        r = client.get("/api/flight/predict", params={"origin": "BLR", "destination": "DEL"})
        assert r.status_code == 200
        body = r.json()
        assert body["ml_model_available"] is False
        assert body["prediction_mode"] == "icao_meteorological_rules"
        assert body["selected_slot"]["ml_prediction"] is None
        icao = body["selected_slot"]["icao_assessment"]
        assert icao["disruption_score_pct"] >= 30.0
        assert "CAT-III" in icao["cat_minimum_status"]
        assert len(body["timeline"]) == 48

    def test_predict_with_trained_xgb_artifact_and_isotonic_calibration(self, monkeypatch, tmp_path):
        # Train a tiny synthetic XGBClassifier purely to test the artifact loading & SHAP pipeline
        rng = np.random.default_rng(42)
        X_syn = rng.normal(size=(80, len(FLIGHT_FEATURE_NAMES))).astype(np.float32)
        y_syn = (rng.uniform(size=80) > 0.7).astype(np.int32)
        clf = xgb.XGBClassifier(n_estimators=5, max_depth=2, eval_metric="logloss")
        clf.fit(X_syn, y_syn)
        clf.save_model(str(tmp_path / "flight_cancellation_xgb.json"))
        np.save(str(tmp_path / "flight_shap_background.npy"), X_syn[:20])

        meta = {
            "active_cross_platform_model": "XGBoost Classifier",
            "benchmark_winner": "LightGBM",
            "feature_names": FLIGHT_FEATURE_NAMES,
            "isotonic_calibration": {
                "x_thresholds": [0.0, 0.5, 1.0],
                "y_values": [0.01, 0.08, 0.60],
            },
        }
        (tmp_path / "flight_model_meta.json").write_text(json.dumps(meta), encoding="utf-8")

        monkeypatch.setattr(flight_predictor, "ARTIFACTS_DIR", str(tmp_path))
        flight_predictor.reset_flight_ml_cache()

        async def fake_grid(self, lat, lon):
            return _fake_wx_grid(vis=400.0, gust=55.0, cape=1800.0, rain=5.0)

        monkeypatch.setattr(FlightPredictorService, "fetch_aviation_hourly_grid", fake_grid)
        r = client.get("/api/flight/predict", params={"origin": "ORD", "destination": "JFK"})
        assert r.status_code == 200
        body = r.json()
        assert body["ml_model_available"] is True
        assert body["prediction_mode"] == "trained_ml"
        ml_pred = body["selected_slot"]["ml_prediction"]
        assert ml_pred is not None
        assert ml_pred["in_training_domain"] is True
        assert 1.0 <= ml_pred["calibrated_probability_pct"] <= 60.0
        assert isinstance(ml_pred["shap_drivers"], list)
        flight_predictor.reset_flight_ml_cache()

    def test_isotonic_interpolation_monotonic(self):
        meta = {"isotonic_calibration": {"x_thresholds": [0.0, 0.5, 1.0], "y_values": [0.005, 0.10, 0.50]}}
        assert apply_isotonic_calibration(0.25, meta) == 0.0525

    def test_resolve_airport_accepts_place_names_and_geocodes(self, monkeypatch):
        import asyncio
        svc = FlightPredictorService()

        async def fake_geocode(query, count=1):
            if "Jaipur" in query:
                return [{"name": "Jaipur", "country": "India", "latitude": 26.9124, "longitude": 75.7873}]
            return []

        monkeypatch.setattr(svc.weather_service, "geocode", fake_geocode)

        res_city = asyncio.run(svc.resolve_airport("Mumbai"))
        assert res_city["iata"] == "BOM"

        res_label = asyncio.run(svc.resolve_airport("Bengaluru (BLR)"))
        assert res_label["iata"] == "BLR"

        res_geo = asyncio.run(svc.resolve_airport("Jaipur, Rajasthan, India"))
        assert res_geo["city"] == "Jaipur"
        assert res_geo["country"] == "India"
        assert res_label["tz"] == "Asia/Kolkata"

    def _use_fake_grid(self, monkeypatch, tmp_path, hours_ahead: int = 170):
        monkeypatch.setattr(flight_predictor, "ARTIFACTS_DIR", str(tmp_path))
        flight_predictor.reset_flight_ml_cache()

        async def fake_grid(self, lat, lon):
            return _fake_wx_grid(hours_ahead=hours_ahead)

        monkeypatch.setattr(FlightPredictorService, "fetch_aviation_hourly_grid", fake_grid)

    def test_predict_keeps_minutes_of_requested_departure(self, monkeypatch, tmp_path):
        # India is UTC+5:30, so 11:00 IST is 05:30 UTC; flooring to the hour shifted it to 10:30 IST.
        self._use_fake_grid(monkeypatch, tmp_path)
        dep = (datetime.now(timezone.utc) + timedelta(hours=5)).replace(minute=30, second=0, microsecond=0)
        r = client.get(
            "/api/flight/predict",
            params={"origin": "BLR", "destination": "DEL", "departure_time": dep.strftime("%Y-%m-%dT%H:%M:%SZ")},
        )
        assert r.status_code == 200
        assert r.json()["flight"]["departure_utc"] == dep.strftime("%Y-%m-%dT%H:%M:00Z")

    def test_predict_rejects_malformed_departure_time(self, monkeypatch, tmp_path):
        self._use_fake_grid(monkeypatch, tmp_path)
        r = client.get(
            "/api/flight/predict", params={"origin": "BLR", "destination": "DEL", "departure_time": "garbage"}
        )
        assert r.status_code == 422

    def test_predict_rejects_departure_outside_forecast_window(self, monkeypatch, tmp_path):
        self._use_fake_grid(monkeypatch, tmp_path)
        for dep in ("2020-01-01T10:00:00Z", (datetime.now(timezone.utc) + timedelta(days=60)).isoformat()):
            r = client.get(
                "/api/flight/predict", params={"origin": "BLR", "destination": "DEL", "departure_time": dep}
            )
            assert r.status_code == 422, dep

    def test_predict_supports_one_month_ahead_climatology_analog(self, monkeypatch, tmp_path):
        self._use_fake_grid(monkeypatch, tmp_path)
        dep = (datetime.now(timezone.utc) + timedelta(days=32)).replace(minute=30, second=0, microsecond=0)

        async def fake_long_range(self, lat, lon, target_dep):
            grid = {}
            base = target_dep.replace(minute=0, second=0, microsecond=0) - timedelta(days=3)
            for offset in range(0, 216):
                t = (base + timedelta(hours=offset)).strftime("%Y-%m-%dT%H:00")
                grid[t] = next(iter(_fake_wx_grid().values()))
            return grid

        monkeypatch.setattr(FlightPredictorService, "fetch_aviation_long_range_grid", fake_long_range)
        r = client.get(
            "/api/flight/predict",
            params={"origin": "BLR", "destination": "DEL", "departure_time": dep.strftime("%Y-%m-%dT%H:%M:00Z")},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["horizon_mode"] == "long_range_climatology_analog"
        assert len(body["timeline"]) > 0

    def test_predict_rejects_same_origin_and_destination(self, monkeypatch, tmp_path):
        self._use_fake_grid(monkeypatch, tmp_path)
        r = client.get("/api/flight/predict", params={"origin": "BLR", "destination": "Bengaluru"})
        assert r.status_code == 422

    def test_timeline_only_contains_slots_covered_by_forecast(self, monkeypatch, tmp_path):
        # A short grid: slots whose arrival falls past its last hour must be dropped,
        # not scored with the last hour's weather.
        self._use_fake_grid(monkeypatch, tmp_path, hours_ahead=60)
        r = client.get("/api/flight/predict", params={"origin": "BLR", "destination": "DEL"})
        assert r.status_code == 200
        timeline = r.json()["timeline"]
        last_hour = (datetime.now(timezone.utc) + timedelta(hours=59)).replace(minute=0, second=0, microsecond=0)
        assert 0 < len(timeline) < 48
        assert all(slot["arrival_utc"] <= last_hour.strftime("%Y-%m-%dT%H:59:00Z") for slot in timeline)

    def test_resolve_airport_rejects_unknown_iata_code(self, monkeypatch):
        import asyncio

        import pytest

        svc = FlightPredictorService()

        async def fake_geocode(query, count=1):
            # Open-Meteo matches "XXX" to an unrelated small town
            return [{"name": "Haßfurt", "country": "Germany", "latitude": 50.03, "longitude": 10.51}]

        monkeypatch.setattr(svc.weather_service, "geocode", fake_geocode)
        with pytest.raises(ValueError):
            asyncio.run(svc.resolve_airport("XXX"))

    def test_live_traffic_returns_honest_structure_on_feed_limit(self, monkeypatch):
        import httpx
        flight_predictor._opensky_cache.clear()

        class Fake429:
            status_code = 429

        async def fake_get(self, url, **kwargs):
            return Fake429()

        monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
        r = client.get("/api/flight/live-traffic", params={"origin": "BLR"})
        assert r.status_code == 200
        data = r.json()
        assert data["available"] is False
        assert data["aircraft"] == []
        assert data["airport"]["iata"] == "BLR"
