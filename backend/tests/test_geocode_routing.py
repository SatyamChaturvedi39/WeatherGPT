"""Place matching and road-route caching in WeatherService."""

import asyncio

import httpx

from app.services.weather import WeatherService


def test_landmark_matches_with_region_suffix():
    assert WeatherService.match_landmark_with_suffix("nandi hills")["name"].startswith("Nandi")
    assert WeatherService.match_landmark_with_suffix("nandi hills, karnataka") is not None
    assert WeatherService.match_landmark_with_suffix("kempegowda airport bangalore") is not None


def test_landmark_does_not_match_other_places_containing_its_name():
    assert WeatherService.match_landmark_with_suffix("kempegowda bus station") is None
    assert WeatherService.match_landmark_with_suffix("kempegowda nagar") is None
    assert WeatherService.match_landmark_with_suffix("near nandi hills road") is None


def test_osrm_failure_is_retried_soon_not_cached_for_30_minutes(monkeypatch):
    calls = {"n": 0}

    async def failing_get(self, url, **kwargs):
        calls["n"] += 1
        raise httpx.ReadTimeout("slow")

    monkeypatch.setattr(httpx.AsyncClient, "get", failing_get)
    svc = WeatherService()
    # The cache is shared across instances; start without other tests' routes in it.
    for k in [k for k in svc._cache if k.startswith("osrm:")]:
        del svc._cache[k]
    args = (12.93, 77.62, 13.37, 77.68)

    first = asyncio.run(svc.get_road_route(*args))
    assert first["route_source"] == "circuity_fallback"

    # Pretend 2 minutes have passed: the fallback must have expired.
    key = next(k for k in svc._cache if k.startswith("osrm:"))
    ts, data = svc._cache[key]
    svc._cache[key] = (ts - 120, data)
    asyncio.run(svc.get_road_route(*args))
    assert calls["n"] == 2
