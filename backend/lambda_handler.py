"""
VialFreeze — AWS Lambda Validation Router (ap-southeast-2, Python 3.12)
Routes:
  - OPTIONS *        -> 200 with CORS headers
  - GET     /health  -> 200 service status + IST timestamp
  - POST    /analyze -> validates payload, fetches live weather, runs thermal ODE, saves session
  - POST    /dispatch -> atomically flips PENDING -> DISPATCHED (blocks RED with 409 Conflict)
  - GET     /sessions -> returns latest sessions sorted by created_at descending
"""

from __future__ import annotations

import base64
import json
import math
import os
from datetime import datetime, timedelta, timezone
from typing import Any

from db import attempt_dispatch, list_recent_sessions, save_session
from safety_hook import enforce_clinical_safety_hook
from agent import run_clinical_agent
from alerts import generate_voice_cue, send_freeze_alert
from physics import normalize_manifest, simulate_carrier_curves
from weather_client import fetch_open_meteo, get_weather

IST = timezone(timedelta(hours=5, minutes=30))

CORS_HEADERS = {
    "Content-Type": "application/json",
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
    if not isinstance(payload, dict):
        raise ValueError("Request body must be a JSON object.")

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

    raw_freezer = -20.0 if payload.get("freezer_temp_c") is None else payload["freezer_temp_c"]
    freezer_temp_c = _check_finite_range("freezer_temp_c", raw_freezer, -30.0, -5.0)

    raw_wait = 0.0 if payload.get("planned_wait_mins") is None else payload["planned_wait_mins"]
    planned_wait_mins = _check_finite_range("planned_wait_mins", raw_wait, 0.0, 480.0)

    vaccines_raw = payload.get("vaccines", payload.get("manifest"))
    if not isinstance(vaccines_raw, list) or len(vaccines_raw) == 0:
        raise ValueError("'vaccines' must be a non-empty list of UIP vaccine names.")
    canonical_vaccines, _, _ = normalize_manifest(vaccines_raw)

    raw_mode = "ice_pack" if payload.get("coolant_mode") is None else payload["coolant_mode"]
    coolant_mode = str(raw_mode).strip().lower()

    override_temp_c: float | None = None
    if payload.get("override_temp_c") is not None:
        override_temp_c = _check_finite_range(
            "override_temp_c", payload["override_temp_c"], -90.0, 70.0
        )
    raw_hack = payload.get("simulated_hack")
    simulated_hack = str(raw_hack).strip()[:500] if isinstance(raw_hack, str) and raw_hack.strip() else None

    raw_agent_text = payload.get("agent_text")
    agent_text = str(raw_agent_text).strip()[:2000] if isinstance(raw_agent_text, str) and raw_agent_text.strip() else ""
   
    raw_lang = str(payload.get("language") or "en-IN").strip()
    language = raw_lang if raw_lang in {"en-IN", "hi-IN"} else "en-IN"

    return {
        "location": location,
        "latitude": latitude,
        "longitude": longitude,
        "freezer_temp_c": freezer_temp_c,
        "planned_wait_mins": planned_wait_mins,
        "vaccines": canonical_vaccines,
        "coolant_mode": coolant_mode,
        "override_temp_c": override_temp_c,
        "simulated_hack": simulated_hack,
        "agent_text": agent_text,
        "language": language,
    }


def _resolve_weather(valid: dict[str, Any]) -> dict[str, Any]:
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


def _extract_heat_breach(analysis: dict[str, Any]) -> tuple[float | None, int | None]:
    max_temp = analysis.get("max_vial_temp_planned_c")
    heat_min = analysis.get("heat_breach_minute")
    points = analysis.get("sampled_points") or []
    if points and isinstance(points, list):
        temps = []
        for pt in points:
            if not isinstance(pt, dict):
                continue
            val = pt.get("planned_vial_c", pt.get("planned_c", pt.get("planned")))
            if val is not None:
                fval = float(val)
                temps.append(fval)
                if heat_min is None and fval > 8.0:
                    heat_min = int(pt.get("minute", pt.get("time_min", pt.get("t", 0))))
        if max_temp is None and temps:
            max_temp = round(max(temps), 2)
    return (float(max_temp) if max_temp is not None else None), heat_min


def _derive_risk_status(analysis: dict[str, Any], ambient_c: float, coolant_mode: str) -> str:
    """Determine RED vs GREEN safety verdict from thermal simulation output."""
    explicit = str(analysis.get("risk_status") or "").upper()
    if explicit in {"RED", "AMBER", "GREEN"}:
        return explicit
    if analysis.get("breach_detected") is True or analysis.get("planned_breach_detected") is True:
        return "RED"
    if (
        analysis.get("freeze_breach_minute") is not None
        or analysis.get("planned_breach_minute") is not None
        or analysis.get("breach_minute") is not None
        or analysis.get("heat_breach_minute") is not None
    ):
        return "RED"

    threshold = analysis.get(
        "critical_freeze_point_c",
        analysis.get(
            "freeze_kill_c",
            analysis.get("freeze_threshold_c", analysis.get("critical_freeze_temp_c")),
        ),
    )
    has_freeze_sensitive = (
        threshold is not None
        if any(
            k in analysis
            for k in (
                "critical_freeze_point_c",
                "freeze_kill_c",
                "freeze_threshold_c",
                "critical_freeze_temp_c",
            )
        )
        else True
    )
    if has_freeze_sensitive and coolant_mode == "ice_pack" and ambient_c <= 0.5:
        return "RED"

    min_planned = analysis.get("min_vial_temp_planned_c")
    if has_freeze_sensitive and min_planned is not None:
        if (threshold is not None and float(min_planned) <= float(threshold)) or float(min_planned) < 0.0:
            return "RED"
    max_planned = analysis.get("max_vial_temp_planned_c")
    if max_planned is not None and float(max_planned) > 8.0:
        return "RED"
    return "GREEN"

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

    # 3. Main thermal analysis endpoint (persists session to DynamoDB)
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
            max_planned_c, heat_breach_min = _extract_heat_breach(analysis)
            analysis["max_vial_temp_planned_c"] = max_planned_c
            analysis["heat_breach_minute"] = heat_breach_min
        except ValueError as err:
            return _response(400, {"error": str(err)})
        except Exception as err:
            return _response(502, {"error": f"Analysis failed: {err}"})

        base_risk = _derive_risk_status(
            analysis, weather["ambient_temp_c"], valid["coolant_mode"]
        )
        physics_for_hook = {
            **analysis,
            "ambient_c": weather["ambient_temp_c"],
            "coolant_mode": valid["coolant_mode"],
            "risk_status": base_risk,
        }

        agent_result = run_clinical_agent(
            weather=weather,
            physics_result=physics_for_hook,
            vaccines=valid["vaccines"],
            risk_status=base_risk,
            coolant_mode=valid["coolant_mode"],
            planned_wait_mins=valid["planned_wait_mins"],
            freezer_temp_c=valid["freezer_temp_c"],
            language=valid["language"],
        )
        effective_agent_text = valid["agent_text"] or agent_result["advisory_text"]

        safety_report = enforce_clinical_safety_hook(
            physics_result=physics_for_hook,
            agent_text=effective_agent_text,
            manifest=valid["vaccines"],
            simulated_hack=valid["simulated_hack"],
        )
        risk_status = safety_report["risk_status"]
        agent_payload = {
            **agent_result,
            "advisory_text": safety_report["sanitized_text"],
        }

        try:
            saved_session = save_session(
                {
                    "location": weather["location"],
                    "ambient_temp_c": weather["ambient_temp_c"],
                    "weather_source": weather.get("source", "unknown"),
                    "vaccines": valid["vaccines"],
                    "coolant_mode": valid["coolant_mode"],
                    "planned_wait_mins": valid["planned_wait_mins"],
                    "freezer_temp_c": valid["freezer_temp_c"],
                    "min_vial_temp_planned_c": analysis.get("min_vial_temp_planned_c"),
                    "planned_min_vial_c": analysis.get("min_vial_temp_planned_c"),
                    "planned_max_vial_c": max_planned_c,
                    "heat_breach": bool(max_planned_c is not None and max_planned_c > 8.0),
                    "planned_min_vial_c": analysis.get("min_vial_temp_planned_c"),
                    "planned_max_vial_c": max_planned_c,
                    "heat_breach": bool(max_planned_c is not None and max_planned_c > 8.0),
                    "min_vial_temp_safe_c": analysis.get("min_vial_temp_safe_c"),
                    "risk_status": risk_status,
                    "guardrail_blocked": safety_report["guardrail_blocked"],
                    "hook_triggered": safety_report["hook_triggered"],
                    "agent_mode": agent_result["agent_mode"],
                }
            )
        except Exception as err:
            return _response(500, {"error": f"Failed to persist session: {err}"})
        
        alert_result = send_freeze_alert(saved_session)
        voice_text = agent_result["advisory_short"]
        is_hi = valid["language"] == "hi-IN"
        if risk_status == "RED" and base_risk != "RED":
            if is_hi:
                voice_text = (
                    f"{weather['location']} के लिए सुरक्षा चेतावनी: डिस्पैच रोकें और "
                    f"पैक करने से पहले सुरक्षित प्रोटोकॉल का पालन करें।"
                )
            else:
                risk_label = (
                    "heat risk above 8 degrees Celsius"
                    if (max_planned_c is not None and max_planned_c > 8.0)
                    else "freeze risk"
                )
                voice_text = (
                    f"Clinical safety override for {weather['location']}: {risk_label} detected. "
                    f"Hold dispatch and follow the VialFreeze safe protocol before packing."
                )
        elif safety_report["hook_triggered"] == "NO_SALT_WATER_OVERRIDE":
            if is_hi:
                voice_text = (
                    f"सुरक्षा चेतावनी: वैक्सीन आइस पैक में नमक या खारा पानी मिलाना सख्त मना है। "
                    f"{voice_text}"
                )
            else:
                voice_text = (
                    f"Safety override: adding salt or brine to vaccine ice packs is strictly prohibited. "
                    f"{voice_text}"
                )
        voice_cue = generate_voice_cue(voice_text, language=valid["language"])

        # Structured trace for AWS CloudWatch Logs
        print(
            json.dumps(
                {
                    "event": "vialfreeze_analyze",
                    "session_id": saved_session["session_id"],
                    "location": weather["location"],
                    "risk_status": risk_status,
                    "agent_mode": agent_result["agent_mode"],
                    "agent_trace": agent_result["agent_trace"],
                    "hook_triggered": safety_report["hook_triggered"],
                    "sns_message_id": alert_result.get("sns_message_id"),
                    "voice_status": voice_cue.get("status"),
                }
            )
        )

        return _response(
            200,
            {
                "status": "ok",
                "session_id": saved_session["session_id"],
                "risk_status": saved_session["risk_status"],
                "dispatch_status": saved_session["dispatch_status"],
                "weather": weather,
                "analysis": analysis,
                "agent": agent_payload,
                "safety_hook": safety_report,
                "alerts": alert_result,
                "voice_cue": voice_cue,
            },
        )

    # 4. Atomic conditional dispatch endpoint (blocks RED at DynamoDB layer)
    if method == "POST" and path == "/dispatch":
        try:
            payload = _parse_json_body(event)
            if not isinstance(payload, dict):
                raise ValueError("Request body must be a JSON object.")
            raw_sid = payload.get("session_id")
            if not isinstance(raw_sid, str) or not (1 <= len(raw_sid.strip()) <= 128):
                raise ValueError("'session_id' must be a non-empty string (max 128 chars).")
            session_id = raw_sid.strip()
        except ValueError as err:
            return _response(400, {"error": str(err)})


        try:
            status_code, body = attempt_dispatch(session_id)
            return _response(status_code, body)
        except Exception as err:
            return _response(500, {"error": f"Dispatch failed: {err}"})

    # 5. Recent sessions audit list
    if method == "GET" and path == "/sessions":
        qparams = event.get("queryStringParameters") or {}
        try:
            limit = int(qparams.get("limit", 10))
        except (TypeError, ValueError):
            limit = 10

        try:
            sessions = list_recent_sessions(limit=limit)
            return _response(
                200,
                {
                    "status": "ok",
                    "count": len(sessions),
                    "sessions": sessions,
                },
            )
        except Exception as err:
            return _response(500, {"error": f"Failed to list sessions: {err}"})

    # 6. Manual PHC Alert endpoint ("Send PHC Alert" button)
    if method == "POST" and path == "/alert":
        try:
            payload = _parse_json_body(event)
            if not isinstance(payload, dict):
                raise ValueError("Request body must be a JSON object.")
        except ValueError as err:
            return _response(400, {"error": str(err)})

        alert_result = send_freeze_alert(payload, force=True)
        return _response(200, {"status": "ok", "alert": alert_result})

    return _response(
        404,
        {
            "error": (
                f"Route {method} {path} not found. "
                "Use GET /health, POST /analyze, POST /dispatch, or GET /sessions."
            )
        },
    )
