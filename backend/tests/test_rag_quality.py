"""
Regression tests for RAG response quality fixes, SHAP observed_value provenance,
and HAL/Vimanapura deduplication across Microclimates and Flood Twin.
"""

from fastapi.testclient import TestClient

from app.main import app
from app.services.flood_twin import unique_zones
from app.services.rag_service import RAGService
from app.services.weather import WeatherService


def test_quantile_row_in_benchmarks_does_not_claim_rain_brier_score():
    r = TestClient(app).get("/api/forecast/benchmarks")
    assert r.status_code == 200
    rows = r.json()["model_comparison"]
    q_row = next(row for row in rows if "Quantile" in row["model"])
    assert q_row["brier_score_rain"] is None


def test_outdoor_activity_caution_never_leaves_blank_or_dangling_punctuation():
    rag = RAGService()
    loc = {"name": "Bengaluru", "country": "India", "latitude": 12.97, "longitude": 77.59}
    ctx_rain_mild = {
        "current": {"temperature_2m": 21.0, "relative_humidity_2m": 80, "wind_speed_10m": 10.0, "precipitation": 0.0, "surface_pressure": 1010},
        "hourly": [{"temperature_2m": 21.0, "precipitation_probability": 55}],
    }
    res = rag._generate_grounded_response("is it safe for running?", "", ctx_rain_mild, loc, [], intent="OUTDOOR_ACTIVITY")
    assert "Take caution:  and" not in res["reply"]
    assert "Take caution: ." not in res["reply"]
    assert "risk of rain" in res["reply"]

    ctx_windy_mild = {
        "current": {"temperature_2m": 21.0, "relative_humidity_2m": 50, "wind_speed_10m": 32.0, "precipitation": 0.0, "surface_pressure": 1010},
        "hourly": [{"temperature_2m": 21.0, "precipitation_probability": 5}],
    }
    res_w = rag._generate_grounded_response("is it safe for running?", "", ctx_windy_mild, loc, [], intent="OUTDOOR_ACTIVITY")
    assert "Take caution: ." not in res_w["reply"]
    assert "strong surface wind" in res_w["reply"]


def test_commute_matches_exact_5pm_hour_instead_of_offset_drift():
    rag = RAGService()
    orig = {"name": "Whitefield", "latitude": 12.97, "longitude": 77.75}
    dest = {"name": "Hsr Layout", "latitude": 12.91, "longitude": 77.64}
    # Simulate API queried at 16:00 local where index 1 is 17:00 (26.2C) and index 4 is 20:00 (21.5C)
    hourly = [
        {"time": "2026-11-28T16:00", "temperature_2m": 27.0, "precipitation_probability": 5, "precipitation": 0.0},
        {"time": "2026-11-28T17:00", "temperature_2m": 26.2, "precipitation_probability": 8, "precipitation": 0.0},
        {"time": "2026-11-28T18:00", "temperature_2m": 24.8, "precipitation_probability": 10, "precipitation": 0.0},
        {"time": "2026-11-28T19:00", "temperature_2m": 23.0, "precipitation_probability": 10, "precipitation": 0.0},
        {"time": "2026-11-28T20:00", "temperature_2m": 21.5, "precipitation_probability": 12, "precipitation": 0.0},
    ]
    ctx = {"current": {"time": "2026-11-28T16:15", "temperature_2m": 27.0, "apparent_temperature": 27.5, "relative_humidity_2m": 50, "precipitation": 0.0, "wind_speed_10m": 8.0}, "hourly": hourly}
    res = rag._generate_commute_raincoat_response(
        orig, ctx, dest, ctx, [],
        "from Whitefield to HSR Layout will I need a raincoat if I ride scooter at 5pm today if it is 1 pm right now",
    )
    reply = res["reply"]
    assert "26.2°C" in reply
    assert "21.5°C" not in reply
    assert "45 km/h" in reply
    assert "Two-Wheeler Riders: 🛵" not in reply


def test_unique_zones_collapses_hal_coordinate_duplicate():
    zones = unique_zones(WeatherService.BANGALORE_MICROCLIMATES)
    names = [z["name"] for z in zones]
    assert "Vimanapura (HAL)" in names
    assert "Vimanapura (HAL Airport)" not in names
    coords = {(round(z["latitude"], 4), round(z["longitude"], 4)) for z in zones}
    assert len(coords) == len(zones)


def test_llm_callers_forward_conversation_history(monkeypatch):
    import asyncio
    import httpx

    captured: list[dict] = []

    class FakeResp:
        status_code = 200

        def json(self):
            return {
                "choices": [{"message": {"content": "ok"}}],
                "candidates": [{"content": {"parts": [{"text": "ok"}]}}],
            }

    async def fake_post(self, url, **kwargs):
        captured.append({"url": url, "json": kwargs.get("json", {})})
        return FakeResp()

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    rag = RAGService()
    rag.groq_api_key = "test-groq"
    rag.gemini_api_key = "test-gemini"
    hist = [{"role": "user", "content": "Compare Whitefield and HSR"}, {"role": "assistant", "content": "Dry right now."}]

    g_res = asyncio.run(rag._call_groq_llm("What about 5pm?", "Temp: 25C", [], None, history=hist))
    assert g_res["reply"] == "ok"
    msgs = captured[0]["json"]["messages"]
    assert msgs[1]["content"] == "Compare Whitefield and HSR"
    assert msgs[2]["content"] == "Dry right now."
    assert msgs[3]["content"] == "What about 5pm?"

    gem_res = asyncio.run(rag._call_gemini_llm("What about 5pm?", "Temp: 25C", [], None, history=hist))
    assert gem_res["reply"] == "ok"
    contents = captured[1]["json"]["contents"]
    assert contents[0]["role"] == "user"
    assert contents[1]["role"] == "model"
    assert "What about 5pm?" in contents[2]["parts"][0]["text"]


def test_history_drops_leading_assistant_greeting():
    hist = [
        {"role": "assistant", "content": "Hi! I'm WeatherGPT."},
        {"role": "user", "content": "Will it rain?"},
        {"role": "assistant", "content": "No."},
    ]
    cleaned = RAGService._clean_history(hist)
    assert [t["role"] for t in cleaned] == ["user", "assistant"]


def test_llm_fallback_continues_after_a_model_times_out(monkeypatch):
    import asyncio

    import httpx

    calls: list[str] = []

    class FakeResp:
        status_code = 200

        def json(self):
            return {"choices": [{"message": {"content": "<think>reasoning here</think>\nCarry a raincoat."}}]}

    async def fake_post(self, url, **kwargs):
        calls.append(kwargs["json"]["model"])
        if len(calls) == 1:
            raise httpx.ReadTimeout("slow primary model")
        return FakeResp()

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    rag = RAGService()
    rag.groq_api_key = "test-groq"
    res = asyncio.run(rag._call_groq_llm("Rain?", "Temp: 25C", [], None))
    assert len(calls) == 2
    # Reasoning-model <think> blocks must not reach the user
    assert res["reply"] == "Carry a raincoat."


def test_koramangala_nandi_hills_tomorrow_4am_entity_time_and_eta():
    import asyncio
    rag = RAGService()
    q = "if i travel by scooter from koramangala to nandi hills tommorow morning at 4 am will i need a raincoat or not"
    entities = rag.extract_location_entities(q)
    assert entities == ["Koramangala", "Nandi Hills"]
    assert rag.classify_intent(q, entities, distance_km=49.0) == "ROAD_COMMUTE_RAINCOAT"

    nandi = asyncio.run(WeatherService().geocode("Nandi Hills", count=1))
    assert nandi and nandi[0]["name"] == "Nandi Hills"
    assert abs(nandi[0]["latitude"] - 13.3702) < 0.05

    orig = {"name": "Koramangala", "latitude": 12.9352, "longitude": 77.6245}
    dest = {"name": "Nandi Hills", "latitude": 13.3702, "longitude": 77.6835}
    hourly = [
        {"time": "2026-11-29T04:00", "temperature_2m": 16.0, "precipitation_probability": 0, "precipitation": 0.0},
        {"time": "2026-11-29T14:00", "temperature_2m": 26.0, "precipitation_probability": 5, "precipitation": 0.0},
        {"time": "2026-11-30T04:00", "temperature_2m": 13.2, "precipitation_probability": 60, "precipitation": 1.2},
        {"time": "2026-11-30T05:00", "temperature_2m": 13.5, "precipitation_probability": 25, "precipitation": 0.0},
    ]
    ctx = {"current": {"time": "2026-11-29T14:15", "temperature_2m": 26.0, "apparent_temperature": 26.5, "relative_humidity_2m": 48, "precipitation": 0.0, "wind_speed_10m": 8.0}, "hourly": hourly}
    res = rag._generate_commute_raincoat_response(
        orig, ctx, dest, ctx, [], q,
        road_route={"distance_km": 71.3, "route_source": "osrm_road_network"},
    )
    reply = res["reply"]
    assert "Nandi Hills" in reply
    assert "Tomorrow 4:00 AM" in reply
    assert "13.2°C" in reply
    assert "1 hr 51 mins" in reply
    assert "71.3 km" in reply
    assert "YES — TAKE / WEAR A RAINCOAT" in reply
