"""
Flight Cancellation Prediction & Aviation Meteorology API Router.
"""

import json
import os
from fastapi import APIRouter, HTTPException, Query

from app.services.flight_predictor import (
    AIRPORTS_REGISTRY,
    ARTIFACTS_DIR,
    FlightInputError,
    FlightPredictorService,
)

router = APIRouter()


@router.get("/airports")
async def list_airports():
    """Return curated Indian and global major airports for quick corridor selection."""
    return {
        "status": "success",
        "airports": list(AIRPORTS_REGISTRY.values()),
    }


@router.get("/predict")
async def predict_flight_cancellation(
    origin: str = Query(..., min_length=2, description="Origin IATA code or city name (e.g. BLR, ORD)"),
    destination: str = Query(..., min_length=2, description="Destination IATA code or city name (e.g. DEL, JFK)"),
    departure_time: str | None = Query(None, description="Optional ISO UTC departure timestamp within the next 7 days"),
):
    """
    Evaluate weather-induced flight cancellation probability across origin and destination
    airports using live Open-Meteo aviation meteorology, Colab-trained ML + TreeSHAP
    (when artifacts exist in ml/artifacts/), and ICAO/DGCA operational weather minimums.
    """
    service = FlightPredictorService()
    try:
        return await service.predict_flight(origin, destination, departure_time)
    except FlightInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Flight prediction compute failed: {exc}")


@router.get("/live-traffic")
async def get_live_airport_traffic(
    origin: str = Query(..., min_length=2, description="Origin IATA code or city name (e.g. BLR, DEL)"),
):
    """Return live airborne ADS-B traffic near the resolved airport from OpenSky Network (never fabricated)."""
    service = FlightPredictorService()
    try:
        return await service.get_live_airport_traffic(origin)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/benchmarks")
async def get_flight_benchmarks():
    """
    Return multi-model comparison benchmarks saved by Flight_Cancellation_Prediction_Colab.ipynb.
    Fails with 503 instead of inventing placeholder metrics if Colab artifacts are not present.
    """
    bench_path = os.path.join(ARTIFACTS_DIR, "flight_benchmark_results.json")
    if os.path.exists(bench_path):
        try:
            with open(bench_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            return {"status": "success", **data}
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to read flight benchmarks: {exc}")

    raise HTTPException(
        status_code=503,
        detail=(
            "Flight cancellation ML benchmarks not found on disk. Run "
            "'ml/notebooks/Flight_Cancellation_Prediction_Colab.ipynb' in Google Colab "
            "and place the exported files in ml/artifacts/."
        ),
    )
