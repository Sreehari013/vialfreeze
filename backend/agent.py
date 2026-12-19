"""
VialFreeze — AWS Strands Clinical Agent with 3 Deterministic @tool Functions
& Unbreakable Deterministic Fallback (ap-southeast-2)
"""

from __future__ import annotations

import contextvars
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from typing import Any

from physics import normalize_manifest, simulate_carrier_curves
from weather_client import fetch_open_meteo

# Graceful import so @tool functions and deterministic fallback ALWAYS run
# even if strands-agents isn't packaged in a minimal Lambda environment.
try:
    from strands import Agent, tool
    from strands.models import BedrockModel

    STRANDS_AVAILABLE = True
except ImportError:
    STRANDS_AVAILABLE = False

    def tool(fn):  # type: ignore[misc]
        return fn


AWS_REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
BEDROCK_MODEL_ID = os.environ.get("BEDROCK_MODEL_ID", "apac.amazon.nova-micro-v1:0")
ENABLE_BEDROCK_AGENT = os.environ.get("ENABLE_BEDROCK_AGENT", "true").strip().lower() == "true"
AGENT_TIMEOUT_SECONDS = float(os.environ.get("AGENT_TIMEOUT_SECONDS", "8.0"))

SYSTEM_PROMPT = """You are VialFreeze's clinical cold-chain safety assistant for India's Universal Immunization Programme (UIP).

STRICT RULES:
1. NEVER invent, estimate, or alter temperatures, conditioning times, or freeze thresholds.
2. ALWAYS call the provided deterministic tools to inspect weather, thermal simulation results, and UIP vial layering.
3. NEVER suggest adding salt, saline, brine, or sodium chloride to ice packs.
4. Output ONLY a crisp 3-bullet PHC morning packing directive using these exact bullet labels:
- **Action Now:** (clear hold/switch/condition or cleared-to-pack instruction using exact tool figures)
- **Vial Layering:** (exact outer buffer vs. inner protected vial placement from build_uip_packing_plan)
- **Shake-Test Verification:** (exact WHO Shake Test guidance from build_uip_packing_plan)
"""

# Per-invocation trace storage (safe across repeated/concurrent Lambda calls)
_current_trace: contextvars.ContextVar[list[dict[str, Any]] | None] = contextvars.ContextVar(
    "_current_trace", default=None
)


def _record_trace(tool_name: str, start_perf: float, status: str, summary: str) -> None:
    trace = _current_trace.get()
    if trace is not None:
        trace.append(
            {
                "tool": tool_name,
                "duration_ms": round((time.perf_counter() - start_perf) * 1000.0, 2),
                "status": status,
                "summary": summary,
            }
        )


def _format_minutes_sec(mins: float | None) -> str:
    """Format fractional minutes into user-friendly 'X min Y sec' (no decimals)."""
    if mins is None or mins <= 0:
        return "0 min"
    total_sec = int(round(float(mins) * 60))
    m, s = divmod(total_sec, 60)
    if s == 0:
        return f"{m} min"
    if m == 0:
        return f"{s} sec"
    return f"{m} min {s} sec"


def _format_minutes_sec_hi(mins: float | None) -> str:
    if mins is None or mins <= 0:
        return "0 मिनट"
    total_sec = int(round(float(mins) * 60))
    m, s = divmod(total_sec, 60)
    if s == 0:
        return f"{m} मिनट"
    if m == 0:
        return f"{s} सेकंड"
    return f"{m} मिनट {s} सेकंड"


# ------------------------------------------------------------------
# 3 Deterministic @tool Functions
# ------------------------------------------------------------------


@tool
def get_live_clinic_weather(lat: float, lon: float) -> dict[str, Any]:
    """Fetch live Open-Meteo ambient temperature and 6-hour forecast for clinic coordinates."""
    t0 = time.perf_counter()
    try:
        lat_f = float(lat)
        lon_f = float(lon)
        if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0):
            raise ValueError(f"Coordinates out of range: ({lat_f}, {lon_f})")

        data = fetch_open_meteo(lat_f, lon_f)
        current = data["current"]
        ambient_c = round(float(current["temperature_2m"]), 2)
        raw_hourly = data.get("hourly", {}).get("temperature_2m") or []
        hourly = [round(float(t if t is not None else ambient_c), 2) for t in raw_hourly[:6]]
        while len(hourly) < 6:
            hourly.append(hourly[-1] if hourly else ambient_c)

        result = {
            "latitude": lat_f,
            "longitude": lon_f,
            "ambient_temp_c": ambient_c,
            "hourly_temps_c": hourly,
            "source": "open_meteo_live",
        }
        _record_trace("get_live_clinic_weather", t0, "ok", f"ambient={ambient_c}°C at ({lat_f:.2f}, {lon_f:.2f})")
        return result
    except Exception as exc:
        _record_trace("get_live_clinic_weather", t0, "error", str(exc))
        raise


@tool
def run_thermal_simulation(
    ambient_c: float,
    wait_mins: float,
    freezer_temp_c: float,
    coolant_mode: str,
    vaccines: list[str],
) -> dict[str, Any]:
    """Run VialFreeze's deterministic 360-minute coupled thermal ODE simulation."""
    t0 = time.perf_counter()
    try:
        sim = simulate_carrier_curves(
            ambient_c=float(ambient_c),
            manifest=list(vaccines),
            planned_wait_mins=float(wait_mins),
            coolant_mode=str(coolant_mode).strip().lower(),
            freezer_temp_c=float(freezer_temp_c),
        )
        cond = sim.get("conditioning") if isinstance(sim.get("conditioning"), dict) else {}

        # Compact summary (omits 25-point curve arrays to keep LLM context crisp)
        summary_dict = {
            "ambient_c": float(ambient_c),
            "coolant_mode": str(coolant_mode).strip().lower(),
            "min_vial_temp_planned_c": sim.get("min_vial_temp_planned_c"),
            "min_vial_temp_safe_c": sim.get("min_vial_temp_safe_c"),
            "planned_breach_minute": sim.get("planned_breach_minute", sim.get("breach_minute")),
            "required_wait_mins": sim.get("required_wait_mins", cond.get("required_wait_mins")),
            "recommended_coolant": sim.get("recommended_coolant", cond.get("recommended_coolant")),
            "outer_buffer": sim.get("outer_buffer", []),
            "inner_protected": sim.get("inner_protected", []),
        }
        _record_trace(
            "run_thermal_simulation",
            t0,
            "ok",
            f"planned_min={summary_dict['min_vial_temp_planned_c']}°C, safe_min={summary_dict['min_vial_temp_safe_c']}°C",
        )
        return summary_dict
    except Exception as exc:
        _record_trace("run_thermal_simulation", t0, "error", str(exc))
        raise


@tool
def build_uip_packing_plan(vaccines: list[str], risk_status: str) -> dict[str, Any]:
    """Build official India UIP vial layering and WHO Shake Test guidance."""
    t0 = time.perf_counter()
    try:
        canon, *_ = normalize_manifest(list(vaccines))
        freeze_safe_set = {"opv", "bcg", "measles"}
        outer_buffer = [v for v in canon if str(v).strip().lower() in freeze_safe_set]
        inner_protected = [v for v in canon if str(v).strip().lower() not in freeze_safe_set]

        risk = str(risk_status or "RED").upper()

        if outer_buffer and inner_protected:
            layering = (
                f"Place freeze-safe buffer vials ({', '.join(outer_buffer)}) along the outer coolant walls "
                f"to shield freeze-sensitive vials ({', '.join(inner_protected)}) packed in the insulated center."
            )
        elif inner_protected:
            layering = (
                f"No freeze-safe buffer vials in manifest—wrap freeze-sensitive vials ({', '.join(inner_protected)}) "
                f"in a dry cardboard/foam barrier in the carrier center, away from direct coolant contact."
            )
        else:
            layering = (
                f"All vials ({', '.join(outer_buffer)}) are freeze-safe; pack evenly inside the carrier and seal lid."
            )

        if inner_protected:
            if risk == "RED":
                shake_test = (
                    f"Perform the WHO Shake Test on any suspected freeze-exposed {', '.join(inner_protected)} vials "
                    f"before use; discard any vial that sediments faster than a control vial."
                )
            else:
                shake_test = (
                    f"Verify {', '.join(inner_protected)} vials remain liquid (+2°C to +8°C) with no ice crystals; "
                    f"run the WHO Shake Test only if unexpected freezing is suspected during transit."
                )
        else:
            shake_test = (
                "WHO Shake Test not required—manifest contains only freeze-safe vaccines (OPV/BCG/Measles)."
            )

        result = {
            "vaccines": canon,
            "risk_status": risk,
            "outer_buffer": outer_buffer,
            "inner_protected": inner_protected,
            "vial_layering": layering,
            "shake_test_verification": shake_test,
        }
        _record_trace(
            "build_uip_packing_plan",
            t0,
            "ok",
            f"outer={outer_buffer}, inner={inner_protected}, risk={risk}",
        )
        return result
    except Exception as exc:
        _record_trace("build_uip_packing_plan", t0, "error", str(exc))
        raise


# ------------------------------------------------------------------
# Deterministic 3-Bullet Fallback & Main Agent Entrypoint
# ------------------------------------------------------------------


def _build_deterministic_directive(
    weather: dict[str, Any],
    physics_result: dict[str, Any],
    vaccines: list[str],
    risk_status: str,
    coolant_mode: str,
    language: str = "en-IN",
) -> tuple[str, str, dict[str, Any]]:
    """Build exact 3-bullet PHC morning directive directly from verified physics_result."""
    plan = build_uip_packing_plan(vaccines, risk_status)
    loc = weather.get("location", "your clinic")
    ambient_c = float(weather.get("ambient_temp_c", physics_result.get("ambient_c", 0.0)))
    min_planned = physics_result.get("min_vial_temp_planned_c")
    max_planned = physics_result.get("max_vial_temp_planned_c")
    is_heat_breach = max_planned is not None and float(max_planned) > 8.0
    cond = physics_result.get("conditioning") if isinstance(physics_result.get("conditioning"), dict) else {}
    req_wait = physics_result.get("required_wait_mins", cond.get("required_wait_mins"))
    rec_coolant = str(physics_result.get("recommended_coolant", cond.get("recommended_coolant")) or "")
    is_subzero = ambient_c <= 0.5 or rec_coolant == "cool_water_pack"

    if risk_status == "RED":
        if is_heat_breach:
            wait_str = _format_minutes_sec(req_wait) if req_wait else "until water droplets rattle inside"
            action_now = (
                f"HOLD DISPATCH at {loc} ({ambient_c:.1f}°C). Cool Water Packs overheat vials to "
                f"{float(max_planned):.1f}°C (above WHO +8.0°C limit)—switch to Conditioned Ice Packs "
                f"(0°C, {wait_str}) before packing."
            )
            advisory_short = (
                f"Alert for {loc}: heat risk above 8 degrees Celsius detected. Hold dispatch and switch "
                f"to conditioned ice packs for {wait_str} before packing."
            )
        elif is_subzero and coolant_mode == "ice_pack":
            if min_planned is not None:
                action_now = (
                    f"HOLD DISPATCH at {loc} ({ambient_c:.1f}°C). Frozen ice packs cannot condition in sub-zero air "
                    f"(predicted min vial temp {float(min_planned):.2f}°C)—switch immediately to Cool Water Packs (+2°C to +8°C) and re-run check."
                )
            else:
                action_now = (
                    f"HOLD DISPATCH at {loc} ({ambient_c:.1f}°C). Switch immediately from frozen ice packs to Cool Water Packs (+2°C to +8°C)."
                )
            advisory_short = (
                f"Alert for {loc}: outside temperature is {ambient_c:.1f} degrees Celsius. "
                f"Hold dispatch and switch to Cool Water Packs immediately to prevent vaccine freezing."
            )
        else:
            wait_str = _format_minutes_sec(req_wait) if req_wait else "until water droplets rattle inside"
            if min_planned is not None:
                action_now = (
                    f"HOLD DISPATCH at {loc} ({ambient_c:.1f}°C). Predicted minimum vial temperature is {float(min_planned):.2f}°C. "
                    f"Condition frozen ice packs in open air for {wait_str} until liquid droplets form inside before packing."
                )
            else:
                action_now = (
                    f"HOLD DISPATCH at {loc} ({ambient_c:.1f}°C). Condition frozen ice packs for {wait_str} before packing."
                )
            advisory_short = (
                f"Alert for {loc}: freeze risk detected. Hold dispatch and condition ice packs for {wait_str} "
                f"until water droplets form inside."
            )
    else:
        if coolant_mode == "cool_water_pack" or is_subzero:
            if min_planned is not None:
                action_now = (
                    f"CLEARED TO PACK at {loc} ({ambient_c:.1f}°C) using Cool Water Packs (+2°C to +8°C). "
                    f"Predicted minimum vial temperature stays safe at {float(min_planned):.2f}°C across the 6-hour transit."
                )
            else:
                action_now = (
                    f"CLEARED TO PACK at {loc} ({ambient_c:.1f}°C) using Cool Water Packs (+2°C to +8°C)."
                )
            advisory_short = (
                f"Clear to pack for {loc} using Cool Water Packs. "
                f"Vial temperatures remain safely above freezing across the 6-hour route."
            )
        else:
            wait_str = _format_minutes_sec(req_wait) if req_wait else "0 min"
            if min_planned is not None:
                action_now = (
                    f"CLEARED TO PACK at {loc} ({ambient_c:.1f}°C). Conditioned ice packs ({wait_str}) keep predicted "
                    f"minimum vial temperature safe at {float(min_planned):.2f}°C across the 6-hour transit."
                )
            else:
                action_now = (
                    f"CLEARED TO PACK at {loc} ({ambient_c:.1f}°C). Proceed with conditioned ice packs."
                )
            advisory_short = (
                f"Clear to pack for {loc}. Conditioned ice packs keep vaccines within safe temperature range across the 6-hour route."
            )

    advisory_text = (
        f"- **Action Now:** {action_now}\n"
        f"- **Vial Layering:** {plan['vial_layering']}\n"
        f"- **Shake-Test Verification:** {plan['shake_test_verification']}"
    )
    advisory_short = re.sub(r"\b1\s+min\b", "1 minute", advisory_short)
    advisory_short = re.sub(r"\bmin\b", "minutes", advisory_short)
    advisory_short = re.sub(r"\b1\s+sec\b", "1 second", advisory_short)
    advisory_short = re.sub(r"\bsec\b", "seconds", advisory_short)
    if language == "hi-IN":
        wait_hi = _format_minutes_sec_hi(req_wait) if req_wait else "जब तक पानी की बूंदें न बन जाएं"
        if risk_status == "RED":
            if is_heat_breach:
                advisory_short = (
                    f"{loc} के लिए गर्मी की चेतावनी: तापमान 8 डिग्री सेल्सियस से ऊपर जा सकता है। "
                    f"डिस्पैच रोकें और आइस पैक को {wait_hi} तक खुले में कंडीशन करके पैक करें।"
                )
            elif is_subzero and coolant_mode == "ice_pack":
                advisory_short = (
                    f"{loc} के लिए चेतावनी: बाहर का तापमान {ambient_c:.1f} डिग्री सेल्सियस है। "
                    f"डिस्पैच रोकें और वैक्सीन को जमने से बचाने के लिए तुरंत कूल वाटर पैक का उपयोग करें।"
                )
            else:
                advisory_short = (
                    f"{loc} के लिए फ्रीज़ चेतावनी: डिस्पैच रोकें और आइस पैक को {wait_hi} तक "
                    f"खुले में रखें जब तक अंदर पानी की बूंदें न बन जाएं।"
                )
        else:
            if coolant_mode == "cool_water_pack" or is_subzero:
                advisory_short = (
                    f"{loc} के लिए पैकिंग सुरक्षित है। कूल वाटर पैक 6 घंटे के सफर में "
                    f"वैक्सीन को सुरक्षित तापमान पर रखेंगे।"
                )
            else:
                advisory_short = (
                    f"{loc} के लिए पैकिंग सुरक्षित है। कंडीशंड आइस पैक 6 घंटे के सफर में "
                    f"वैक्सीन को सुरक्षित तापमान पर रखेंगे।"
                )

    return advisory_text, advisory_short, plan


def run_clinical_agent(
    weather: dict[str, Any],
    physics_result: dict[str, Any],
    vaccines: list[str],
    risk_status: str,
    coolant_mode: str = "ice_pack",
    planned_wait_mins: float = 0.0,
    freezer_temp_c: float = -20.0,
    use_bedrock: bool | None = None,
    timeout_seconds: float | None = None,
    language: str = "en-IN"
) -> dict[str, Any]:
    """
    Invoke the AWS Strands Agent with a tight timeout and guaranteed deterministic fallback.
    Records every tool call name and execution duration (ms) in `agent_trace`.
    """
    trace: list[dict[str, Any]] = []
    token = _current_trace.set(trace)

    should_use_bedrock = ENABLE_BEDROCK_AGENT if use_bedrock is None else bool(use_bedrock)
    timeout_s = AGENT_TIMEOUT_SECONDS if timeout_seconds is None else float(timeout_seconds)

    try:
        # Always compute deterministic short cue + packing plan as baseline/fallback
        fallback_text, advisory_short, packing_plan = _build_deterministic_directive(
            weather=weather,
            physics_result=physics_result,
            vaccines=vaccines,
            risk_status=risk_status,
            coolant_mode=coolant_mode,
            language=language,
        )

        if not should_use_bedrock or not STRANDS_AVAILABLE:
            reason = "bedrock_disabled" if not should_use_bedrock else "strands_sdk_not_installed"
            return {
                "advisory_text": fallback_text,
                "advisory_short": advisory_short,
                "agent_mode": "deterministic-fallback",
                "model_id": BEDROCK_MODEL_ID,
                "agent_trace": trace,
                "packing_plan": packing_plan,
                "fallback_reason": reason,
            }

        def _invoke_strands() -> str:
            t0 = time.perf_counter()
            model = BedrockModel(model_id=BEDROCK_MODEL_ID, region_name=AWS_REGION)
            agent = Agent(
                model=model,
                system_prompt=SYSTEM_PROMPT,
                tools=[
                    get_live_clinic_weather,
                    run_thermal_simulation,
                    build_uip_packing_plan,
                ],
            )
            user_prompt = (
                f"Generate the 3-bullet PHC morning packing directive for clinic '{weather.get('location')}' "
                f"(lat={weather.get('latitude')}, lon={weather.get('longitude')}, ambient={weather.get('ambient_temp_c')}°C). "
                f"Vaccines: {vaccines}. Planned coolant: {coolant_mode}, planned wait: {planned_wait_mins} min, "
                f"freezer: {freezer_temp_c}°C, current physics risk_status: {risk_status}. "
                f"Call build_uip_packing_plan and run_thermal_simulation to ground every number."
            )
            response = agent(user_prompt)
            text = str(response).strip()
            _record_trace("strands_bedrock_agent", t0, "ok", f"model={BEDROCK_MODEL_ID}, chars={len(text)}")
            return text

        executor = ThreadPoolExecutor(max_workers=1)
        try:
            ctx = contextvars.copy_context()
            future = executor.submit(ctx.run, _invoke_strands)
            agent_output = future.result(timeout=timeout_s)

            if not agent_output:
                raise ValueError("Empty response from Strands Agent")

            return {
                "advisory_text": agent_output,
                "advisory_short": advisory_short,
                "agent_mode": "strands-bedrock",
                "model_id": BEDROCK_MODEL_ID,
                "agent_trace": trace,
                "packing_plan": packing_plan,
                "fallback_reason": None,
            }
        except FuturesTimeoutError:
            _record_trace("strands_bedrock_agent", time.perf_counter(), "timeout", f"exceeded {timeout_s}s")
            return {
                "advisory_text": fallback_text,
                "advisory_short": advisory_short,
                "agent_mode": "deterministic-fallback",
                "model_id": BEDROCK_MODEL_ID,
                "agent_trace": trace,
                "packing_plan": packing_plan,
                "fallback_reason": f"timeout_after_{timeout_s}s",
            }
        except Exception as exc:
            _record_trace("strands_bedrock_agent", time.perf_counter(), "fallback", str(exc)[:180])
            return {
                "advisory_text": fallback_text,
                "advisory_short": advisory_short,
                "agent_mode": "deterministic-fallback",
                "model_id": BEDROCK_MODEL_ID,
                "agent_trace": trace,
                "packing_plan": packing_plan,
                "fallback_reason": str(exc)[:180],
            }
        finally:
            executor.shutdown(wait=False, cancel_futures=True)

    finally:
        _current_trace.reset(token)
