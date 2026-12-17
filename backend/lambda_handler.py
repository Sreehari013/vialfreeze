"""
VialFreeze — AWS Lambda Validation Router (ap-south-1, Python 3.12)
Routes:
  - OPTIONS *       -> 200 with CORS headers
  - GET     /health -> 200 service status + IST timestamp
  - POST    /analyze -> validates payload, fetches live weather, runs thermal ODE
"""

from __future__ import annotations

import base64
import json
import math
import os
from datetime import datetime, timedelta, timezone
from typing import Any

from physics import normalize_manifest, simulate_carrier_curves
from weather_client import fetch_open_meteo, get_weather

IST = timezone(timedelta(hours=5, minutes=30))

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
}


def _response(status_code: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": CORS_HEADERS,
        "body": json.dumps(body, allow_nan=False),
    }


def _check_finite_range(name: str, raw: Any, low: float, high: float) -> float:
    if isinstance(raw, bool):
        raise ValueError(f"{name} must be a number between {low} and {high}.")
    try:
        val = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a number between {low} and {high}.") from exc
    if not math.isfinite(val) or val < low or val > high:
        raise ValueError(f"{name} must be between {low} and {high} (got {raw}).")
    return val


def validate_analyze_payload(payload: Any) -> dict[str, Any]:
    """
    Validate POST /analyze payload:
      - Either valid (latitude, longitude) in [-90, 90] / [-180, 180] OR a location city string
      - freezer_temp_c in [-30, -5] (default -20.0)
      - planned_wait_mins in [0, 480] (default 0.0)
      - non-empty vaccines list of official UIP vaccine names
      - optional coolant_mode ('ice_pack' | 'cool_water_pack') and override_temp_c
    """
    if not isinstance(payload, dict):
        raise ValueError("Request body must be a JSON object.")

    # 1. Location or Coordinates
    has_lat = payload.get("latitude") is not None
    has_lon = payload.get("longitude") is not None
    raw_location = payload.get("location")

    latitude: float | None = None
    longitude: float | None = None
    location: str | None = None

    if has_lat or has_lon:
        if not (has_lat and has_lon):
            raise ValueError("Both latitude and longitude must be provided together.")
        latitude = _check_finite_range("latitude", payload["latitude"], -90.0, 90.0)
        longitude = _check_finite_range("longitude", payload["longitude"], -180.0, 180.0)

    if raw_location is not None:
        if not isinstance(raw_location, str) or not raw_location.strip():
            raise ValueError("location must be a non-empty city or scenario name.")
        location = raw_location.strip()

    if location is None and latitude is None:
        raise ValueError("Provide either 'location' (city name) or 'latitude' and 'longitude'.")

       # 2. Freezer temperature (-30°C to -5°C)
    raw_freezer = -20.0 if payload.get("freezer_temp_c") is None else payload["freezer_temp_c"]
    freezer_temp_c = _check_finite_range("freezer_temp_c", raw_freezer, -30.0, -5.0)

    # 3. Planned conditioning wait time (0 to 480 minutes)
    raw_wait = 0.0 if payload.get("planned_wait_mins") is None else payload["planned_wait_mins"]
    planned_wait_mins = _check_finite_range("planned_wait_mins", raw_wait, 0.0, 480.0)


    # 4. Non-empty UIP vaccines list (accepts 'vaccines' or alias 'manifest')
    vaccines_raw = payload.get("vaccines", payload.get("manifest"))
    if not isinstance(vaccines_raw, list) or len(vaccines_raw) == 0:
        raise ValueError("'vaccines' must be a non-empty list of UIP vaccine names.")
    canonical_vaccines, _, _ = normalize_manifest(vaccines_raw)

    # 5. Coolant mode
    raw_mode = "ice_pack" if payload.get("coolant_mode") is None else payload["coolant_mode"]
    coolant_mode = str(raw_mode).strip().lower()


    # 6. Optional ambient temperature override (for UI sliders / stress tests)
    override_temp_c: float | None = None
    if payload.get("override_temp_c") is not None:
        override_temp_c = _check_finite_range(
            "override_temp_c", payload["override_temp_c"], -90.0, 70.0
        )

    return {
        "location": location,
        "latitude": latitude,
        "longitude": longitude,
        "freezer_temp_c": freezer_temp_c,
        "planned_wait_mins": planned_wait_mins,
        "vaccines": canonical_vaccines,
        "coolant_mode": coolant_mode,
        "override_temp_c": override_temp_c,
    }


def _resolve_weather(valid: dict[str, Any]) -> dict[str, Any]:
    """Fetch live weather by city name OR direct coordinates, with override support."""
    if valid["location"] is not None:
        return get_weather(valid["location"], override_temp_c=valid["override_temp_c"])

    lat = valid["latitude"]
    lon = valid["longitude"]
    now_ist = datetime.now(IST).isoformat(timespec="seconds")

    if valid["override_temp_c"] is not None:
        temp = round(valid["override_temp_c"], 2)
        return {
            "location": f"{lat:.4f}, {lon:.4f}",
            "latitude": lat,
            "longitude": lon,
            "ambient_temp_c": temp,
            "hourly_temps_c": [temp] * 6,
            "humidity_pct": None,
            "wind_speed_kmh": None,
            "source": "manual_override",
            "timestamp_ist": now_ist,
        }

    data = fetch_open_meteo(lat, lon)
    current = data["current"]
    ambient_c = round(float(current["temperature_2m"]), 2)
    raw_hourly = data.get("hourly", {}).get("temperature_2m") or []
    hourly = [round(float(t if t is not None else ambient_c), 2) for t in raw_hourly[:6]]
    while len(hourly) < 6:
        hourly.append(hourly[-1] if hourly else ambient_c)

    return {
        "location": f"{lat:.4f}, {lon:.4f}",
        "latitude": lat,
        "longitude": lon,
        "ambient_temp_c": ambient_c,
        "hourly_temps_c": hourly,
        "humidity_pct": current.get("relative_humidity_2m"),
        "wind_speed_kmh": current.get("wind_speed_10m"),
        "source": "open_meteo_live",
        "timestamp_ist": current.get("time", now_ist),
    }


def _parse_json_body(event: dict[str, Any]) -> Any:
    raw_body = event.get("body")
    if raw_body is None or raw_body == "":
        raise ValueError("Request body is required and must be valid JSON.")
    if isinstance(raw_body, dict):
        return raw_body
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")
    try:
        return json.loads(raw_body)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid JSON body: {exc.msg}") from exc


def lambda_handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    """AWS Lambda Function URL / API Gateway entrypoint."""
    http_ctx = (event.get("requestContext") or {}).get("http") or {}
    method = str(http_ctx.get("method") or event.get("httpMethod") or "GET").upper()
    raw_path = str(event.get("rawPath") or event.get("path") or "/")
    path = raw_path.rstrip("/") or "/"

    # 1. CORS preflight
    if method == "OPTIONS":
        return _response(200, {"status": "ok"})

    # 2. Health check
    if method == "GET" and path == "/health":
        return _response(
            200,
            {
                "status": "healthy",
                "service": "vialfreeze-api",
                "region": os.environ.get("AWS_REGION", "ap-southeast-2"),
                "timestamp_ist": datetime.now(IST).isoformat(timespec="seconds"),
            },
        )

    # 3. Main thermal analysis endpoint
    if method == "POST" and path == "/analyze":
        try:
            payload = _parse_json_body(event)
            valid = validate_analyze_payload(payload)
        except ValueError as err:
            return _response(400, {"error": str(err)})

        try:
            weather = _resolve_weather(valid)
            analysis = simulate_carrier_curves(
                ambient_c=weather["ambient_temp_c"],
                manifest=valid["vaccines"],
                planned_wait_mins=valid["planned_wait_mins"],
                coolant_mode=valid["coolant_mode"],
                freezer_temp_c=valid["freezer_temp_c"],
            )
        except ValueError as err:
            return _response(400, {"error": str(err)})
        except Exception as err:
            return _response(502, {"error": f"Analysis failed: {err}"})

        return _response(
            200,
            {
                "status": "ok",
                "weather": weather,
                "analysis": analysis,
            },
        )

    return _response(
        404,
        {"error": f"Route {method} {path} not found. Use GET /health or POST /analyze."},
    )


if __name__ == "__main__":
    print("=== Local Lambda Router Smoke Test ===")
    h = lambda_handler({"requestContext": {"http": {"method": "GET"}}, "rawPath": "/health"})
    print("GET /health ->", h["statusCode"], h["body"])

    bad = lambda_handler(
        {
            "requestContext": {"http": {"method": "POST"}},
            "rawPath": "/analyze",
            "body": json.dumps({"latitude": 999, "longitude": 77.5, "vaccines": ["HepB"]}),
        }
    )
    print("POST /analyze (invalid) ->", bad["statusCode"], bad["body"])

    ok = lambda_handler(
        {
            "requestContext": {"http": {"method": "POST"}},
            "rawPath": "/analyze",
            "body": json.dumps(
                {
                    "latitude": 34.1526,
                    "longitude": 77.5771,
                    "freezer_temp_c": -20.0,
                    "planned_wait_mins": 30,
                    "vaccines": ["HepB", "OPV"],
                }
            ),
        }
    )
    parsed = json.loads(ok["body"])
    print(
        "POST /analyze (Leh coords) ->",
        ok["statusCode"],
        f"Ambient={parsed['weather']['ambient_temp_c']}°C,",
        f"PlannedMin={parsed['analysis']['min_vial_temp_planned_c']}°C,",
        f"SafeMin={parsed['analysis']['min_vial_temp_safe_c']}°C",
    )
