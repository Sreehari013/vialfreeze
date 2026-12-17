"""
VialFreeze — Stage 1: Real-Time Weather Ingestion (Open-Meteo Forecast + Geocoding)
Pure Python 3.12 (zero external dependencies — AWS Lambda ready).
"""

from __future__ import annotations

import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

IST = timezone(timedelta(hours=5, minutes=30))
OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"

# Fast presets with realistic December (winter) offline fallbacks
ROUTE_PRESETS: dict[str, dict[str, Any]] = {
    "leh": {
        "name": "Leh, Ladakh, India",
        "lat": 34.1526,
        "lon": 77.5771,
        "winter_fallback_c": -8.0,
    },
    "shimla": {
        "name": "Shimla, Himachal Pradesh, India",
        "lat": 31.1048,
        "lon": 77.1734,
        "winter_fallback_c": 4.0,
    },
    "gorakhpur": {
        "name": "Gorakhpur, Uttar Pradesh, India",
        "lat": 26.7606,
        "lon": 83.3732,
        "winter_fallback_c": 18.0,
    },
}

# Explicit stress-test scenarios (never disguised as live winter weather)
STRESS_SCENARIOS: dict[str, dict[str, Any]] = {
    "leh_extreme_cold": {
        "city": "leh",
        "temp_c": -10.0,
        "label": "Leh Extreme Cold (-10°C)",
    },
    "shimla_subzero": {
        "city": "shimla",
        "temp_c": -2.0,
        "label": "Shimla Sub-Zero Freeze Risk (-2°C)",
    },
    "gorakhpur_summer_heatwave": {
        "city": "gorakhpur",
        "temp_c": 38.0,
        "label": "Gorakhpur Summer Heatwave (+38°C)",
    },
}


def _http_get_json(url: str, timeout: int = 10, retries: int = 2) -> dict[str, Any]:
    """Perform an HTTPS GET with retry on transient network/SSL timeouts."""
    req = urllib.request.Request(url, headers={"User-Agent": "VialFreeze/1.0"})
    last_err: Exception | None = None

    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            # Don't retry client errors like 400/404; retry 429/5xx
            if exc.code < 500 and exc.code != 429:
                raise
            last_err = exc
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
            last_err = exc

        if attempt < retries - 1:
            time.sleep(0.5 * (attempt + 1))

    assert last_err is not None
    raise last_err


def geocode_city(city_name: str, timeout: int = 10) -> dict[str, Any]:
    """Resolve any city name worldwide to latitude/longitude via Open-Meteo."""
    cleaned = city_name.strip()
    if not cleaned:
        raise ValueError("City name cannot be empty.")

    params = urllib.parse.urlencode(
        {"name": cleaned, "count": 1, "language": "en", "format": "json"}
    )
    data = _http_get_json(f"{OPEN_METEO_GEOCODE_URL}?{params}", timeout=timeout)
    results = data.get("results")
    if not results:
        raise ValueError(f"Location '{cleaned}' not found by Open-Meteo Geocoding.")

    top = results[0]
    parts = [top.get("name"), top.get("admin1"), top.get("country")]
    display_name = ", ".join(str(p) for p in parts if p)
    return {
        "name": display_name or cleaned,
        "lat": float(top["latitude"]),
        "lon": float(top["longitude"]),
    }


def fetch_open_meteo(lat: float, lon: float, timeout: int = 10) -> dict[str, Any]:
    """Fetch current ambient weather and 6-hour forecast from Open-Meteo."""
    params = urllib.parse.urlencode(
        {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,wind_speed_10m",
            "hourly": "temperature_2m",
            "forecast_hours": 6,
            "timezone": "Asia/Kolkata",
        }
    )
    return _http_get_json(f"{OPEN_METEO_FORECAST_URL}?{params}", timeout=timeout)


def _validate_override_temp(value: float) -> float:
    temp = float(value)
    if not math.isfinite(temp):
        raise ValueError("override_temp_c must be a finite number.")
    if temp < -90.0 or temp > 70.0:
        raise ValueError("override_temp_c must be between -90°C and +70°C.")
    return round(temp, 2)


def get_weather(
    location: str,
    override_temp_c: float | None = None,
    use_live: bool = True,
) -> dict[str, Any]:
    """
    Get live ambient weather for ANY city (preset or custom city name),
    or apply an explicit manual temperature override / stress scenario.
    """
    if not isinstance(location, str) or not location.strip():
        raise ValueError("location must be a non-empty string.")

    raw_name = location.strip()
    key = raw_name.lower()
    now_ist = datetime.now(IST).isoformat(timespec="seconds")

    # Path 0: Named stress-test scenario
    if key in STRESS_SCENARIOS:
        scenario = STRESS_SCENARIOS[key]
        preset = ROUTE_PRESETS[scenario["city"]]
        temp = scenario["temp_c"]
        return {
            "query": key,
            "location": preset["name"],
            "scenario_label": scenario["label"],
            "latitude": preset["lat"],
            "longitude": preset["lon"],
            "ambient_temp_c": temp,
            "hourly_temps_c": [temp] * 6,
            "humidity_pct": None,
            "wind_speed_kmh": None,
            "source": "stress_scenario",
            "timestamp_ist": now_ist,
        }

    preset = ROUTE_PRESETS.get(key)

    # Path 1: Manual override (works even offline for custom cities)
    if override_temp_c is not None:
        temp = _validate_override_temp(override_temp_c)
        if preset:
            place = {"name": preset["name"], "lat": preset["lat"], "lon": preset["lon"]}
        else:
            try:
                place = geocode_city(raw_name)
            except Exception:
                place = {"name": raw_name, "lat": None, "lon": None}
        return {
            "query": key,
            "location": place["name"],
            "latitude": place["lat"],
            "longitude": place["lon"],
            "ambient_temp_c": temp,
            "hourly_temps_c": [temp] * 6,
            "humidity_pct": None,
            "wind_speed_kmh": None,
            "source": "manual_override",
            "timestamp_ist": now_ist,
        }

    # Resolve coordinates for live lookup
    if preset:
        place = {"name": preset["name"], "lat": preset["lat"], "lon": preset["lon"]}
    else:
        try:
            place = geocode_city(raw_name)
        except ValueError:
            raise
        except Exception as exc:
            raise RuntimeError(f"Could not geocode '{raw_name}': {exc}") from exc

    # Path 2: Live Open-Meteo weather
    if use_live:
        try:
            data = fetch_open_meteo(place["lat"], place["lon"])
            current = data["current"]
            raw_temp = current.get("temperature_2m")
            if raw_temp is None:
                raise ValueError("Missing current temperature_2m in API response.")
            ambient_c = round(float(raw_temp), 2)

            raw_hourly = data.get("hourly", {}).get("temperature_2m") or []
            hourly = [
                round(float(t if t is not None else ambient_c), 2)
                for t in raw_hourly[:6]
            ]
            # Pad cleanly to 6 hours if API returns fewer slots
            while len(hourly) < 6:
                hourly.append(hourly[-1] if hourly else ambient_c)

            return {
                "query": key,
                "location": place["name"],
                "latitude": place["lat"],
                "longitude": place["lon"],
                "ambient_temp_c": ambient_c,
                "hourly_temps_c": hourly,
                "humidity_pct": current.get("relative_humidity_2m"),
                "wind_speed_kmh": current.get("wind_speed_10m"),
                "source": "open_meteo_live",
                "timestamp_ist": current.get("time", now_ist),
            }
        except (
            urllib.error.URLError,
            TimeoutError,
            OSError,
            KeyError,
            TypeError,
            ValueError,
        ) as exc:
            fallback_reason = str(exc)
    else:
        fallback_reason = "live_disabled"

    # Path 3: Realistic seasonal offline fallback (presets only)
    if not preset:
        raise RuntimeError(f"Live weather unavailable for '{raw_name}': {fallback_reason}")

    fallback_temp = preset["winter_fallback_c"]
    return {
        "query": key,
        "location": place["name"],
        "latitude": place["lat"],
        "longitude": place["lon"],
        "ambient_temp_c": fallback_temp,
        "hourly_temps_c": [fallback_temp] * 6,
        "humidity_pct": None,
        "wind_speed_kmh": None,
        "source": "winter_offline_fallback",
        "fallback_reason": fallback_reason,
        "timestamp_ist": now_ist,
    }


if __name__ == "__main__":
    print("=== 1. Live Presets + Custom Judge Cities ===")
    for city in ("leh", "shimla", "gorakhpur", "Dras", "Coimbatore"):
        res = get_weather(city)
        print(
            f"{res['location']:34s} | "
            f"Ambient: {res['ambient_temp_c']:6.2f}°C | "
            f"Hum: {str(res['humidity_pct']):>4s}% | "
            f"Wind: {str(res['wind_speed_kmh']):>5s} km/h | "
            f"Source: {res['source']}"
        )

    print("\n=== 2. Stress Scenario & Edge-Case Checks ===")
    stress = get_weather("gorakhpur_summer_heatwave")
    print(f"Stress Scenario OK -> {stress['scenario_label']} ({stress['source']})")

    offline_preset = get_weather("gorakhpur", use_live=False)
    print(f"Offline Winter Fallback OK -> {offline_preset['ambient_temp_c']}°C ({offline_preset['source']})")

    for bad_input in ("", "NotARealCityXYZ123"):
        try:
            get_weather(bad_input)
        except ValueError as err:
            print(f"Validation OK for {bad_input!r} -> {err}")

    try:
        get_weather("leh", override_temp_c=float("nan"))
    except ValueError as err:
        print(f"NaN Guard OK -> {err}")
