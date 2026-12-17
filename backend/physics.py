"""
VialFreeze — Deterministic Thermal ODE Physics Engine
Pure Python 3.12 (zero external dependencies — AWS Lambda ready).

Stage A (compute_conditioning_minutes):
  Newton's convective warming of ice packs from freezer_temp_c (-20.0°C) to 0.0°C
  with k_cond = 0.0115 / min, plus sub-zero ambient detection (<= 0.5°C).

Stage B (simulate_carrier_curves):
  360-minute coupled 2-node Euler integration (dt = 1 min) comparing:
    - Planned Protocol (user's planned_wait_mins + coolant_mode)
    - Safe Protocol (full required_wait_mins OR Cool Water Packs at +4.0°C)
  Includes 35% inner heat-transfer shielding when UIP buffer vials are present.
"""

from __future__ import annotations

import math
from typing import Any

# Official India UIP (Universal Immunization Programme) vaccine thermal catalog
UIP_VACCINES: dict[str, dict[str, Any]] = {
    # Tier 1: Critical freeze-sensitive (-0.5°C freeze kill)
    "HepB": {"freeze_point_c": -0.5, "freeze_safe": False, "role": "inner_protected"},
    "Pentavalent": {"freeze_point_c": -0.5, "freeze_safe": False, "role": "inner_protected"},
    "PCV": {"freeze_point_c": -0.5, "freeze_safe": False, "role": "inner_protected"},
    # Tier 2: Moderate freeze-sensitive (-3.0°C freeze kill)
    "IPV": {"freeze_point_c": -3.0, "freeze_safe": False, "role": "inner_protected"},
    "DPT": {"freeze_point_c": -3.0, "freeze_safe": False, "role": "inner_protected"},
    "TT": {"freeze_point_c": -3.0, "freeze_safe": False, "role": "inner_protected"},
    # Tier 3: Freeze-safe buffer vials (thermal shield)
    "OPV": {"freeze_point_c": None, "freeze_safe": True, "role": "outer_buffer"},
    "BCG": {"freeze_point_c": None, "freeze_safe": True, "role": "outer_buffer"},
    "Measles": {"freeze_point_c": None, "freeze_safe": True, "role": "outer_buffer"},
}

# Case-insensitive lookup map so inputs like "hepb" or "OPV" normalize cleanly
_VACCINE_CANONICAL: dict[str, str] = {k.lower(): k for k in UIP_VACCINES}

# Thermodynamic constants
DEFAULT_FREEZER_TEMP_C = -20.0
DEFAULT_K_COND = 0.0115             # Ice-pack open-air convective warming (1 / min)
SUBZERO_THRESHOLD_C = 0.5           # Below this, open-air conditioning is impossible
COOL_WATER_PACK_TEMP_C = 4.0        # Safe liquid water-pack starting temperature (°C)
DEFAULT_INITIAL_VIAL_C = 5.0        # Midpoint of WHO 2°C–8°C cold-chain band
DEFAULT_ALPHA_IN = 0.025            # Baseline pack-to-vial heat coupling (1 / min)
BUFFER_SHIELD_REDUCTION = 0.35      # 35% reduction in alpha_in with buffer vials
DEFAULT_K_WALL = 0.0022             # Carrier insulation wall leak to ambient (1 / min)
DEFAULT_ALPHA_PACK_VIAL = 0.012     # Vial-to-pack reciprocal coupling (1 / min)
DEFAULT_K_VIAL_AMB = 0.0            # Minor direct ambient leak to vial core (1 / min)
LATENT_MELT_BUDGET_C = 18.0         # Ice-pack 0°C melting plateau energy (°C-eq)
LATENT_FREEZE_BUDGET_C = 22.0       # Cool-water-pack 0°C freezing plateau energy (°C-eq)
SIMULATION_MINUTES = 360            # 6-hour transit window
SAMPLE_STEP_MINUTES = 15            # 15-minute sampling: [0, 15, 30, ..., 360]


def _validate_finite(name: str, value: float) -> float:
    val = float(value)
    if not math.isfinite(val):
        raise ValueError(f"{name} must be a finite number.")
    return val


def normalize_manifest(manifest: list[str]) -> tuple[list[str], dict[str, list[str]], float | None]:
    """
    Validate UIP vaccine names, build outer_buffer vs. inner_protected layout,
    and determine the strictest (highest) freeze-kill threshold in the carrier.
    """
    if isinstance(manifest, str) or not manifest:
        raise ValueError("manifest must be a non-empty list of UIP vaccine names.")

    canonical_list: list[str] = []
    outer_buffer: list[str] = []
    inner_protected: list[str] = []
    freeze_points: list[float] = []

    for raw in manifest:
        key = str(raw).strip().lower()
        if key not in _VACCINE_CANONICAL:
            valid = ", ".join(UIP_VACCINES.keys())
            raise ValueError(f"Unknown UIP vaccine '{raw}'. Valid options: {valid}")
        name = _VACCINE_CANONICAL[key]
        if name not in canonical_list:
            canonical_list.append(name)
            info = UIP_VACCINES[name]
            if info["freeze_safe"]:
                outer_buffer.append(name)
            else:
                inner_protected.append(name)
                freeze_points.append(float(info["freeze_point_c"]))

    # Strictest freeze threshold (e.g., -0.5°C is stricter than -3.0°C)
    critical_freeze_c = max(freeze_points) if freeze_points else None
    packing_layout = {
        "outer_buffer": outer_buffer,
        "inner_protected": inner_protected,
    }
    return canonical_list, packing_layout, critical_freeze_c


def compute_conditioning_minutes(
    ambient_c: float,
    freezer_temp_c: float = DEFAULT_FREEZER_TEMP_C,
    k_cond: float = DEFAULT_K_COND,
) -> dict[str, Any]:
    """
    Stage A: Compute required open-air ice-pack conditioning time from freezer_temp_c
    to 0.0°C using Newton's convective warming equation:
        T(t) = T_amb + (T_0 - T_amb) * exp(-k_cond * t)
        => t = (1 / k_cond) * ln((T_amb - T_0) / T_amb)
    """
    ambient_c = _validate_finite("ambient_c", ambient_c)
    freezer_temp_c = _validate_finite("freezer_temp_c", freezer_temp_c)
    k_cond = _validate_finite("k_cond", k_cond)
    if k_cond <= 0:
        raise ValueError("k_cond must be positive.")

    # Sub-zero / near-freezing ambient edge case: ice packs cannot warm to 0°C in open air
    if ambient_c <= SUBZERO_THRESHOLD_C:
        return {
            "ambient_c": round(ambient_c, 2),
            "freezer_temp_c": round(freezer_temp_c, 2),
            "k_cond": k_cond,
            "required_wait_mins": None,
            "recommended_coolant": "cool_water_pack",
            "subzero_ambient": True,
        }

    if freezer_temp_c >= 0.0:
        required_wait = 0.0
    else:
        required_wait = (1.0 / k_cond) * math.log((ambient_c - freezer_temp_c) / ambient_c)

    return {
        "ambient_c": round(ambient_c, 2),
        "freezer_temp_c": round(freezer_temp_c, 2),
        "k_cond": k_cond,
        "required_wait_mins": round(required_wait, 2),
        "recommended_coolant": "conditioned_ice_pack",
        "subzero_ambient": False,
    }


def _pack_temp_after_conditioning(
    ambient_c: float,
    wait_mins: float,
    freezer_temp_c: float = DEFAULT_FREEZER_TEMP_C,
    k_cond: float = DEFAULT_K_COND,
) -> float:
    """Compute ice-pack temperature after `wait_mins` of open-air conditioning (capped at 0°C)."""
    wait_mins = max(0.0, _validate_finite("wait_mins", wait_mins))
    temp = ambient_c + (freezer_temp_c - ambient_c) * math.exp(-k_cond * wait_mins)
    return min(0.0, temp)


def _run_carrier_ode(
    ambient_c: float,
    initial_pack_c: float,
    alpha_in: float,
    initial_vial_c: float = DEFAULT_INITIAL_VIAL_C,
    duration_minutes: int = SIMULATION_MINUTES,
) -> list[tuple[int, float, float]]:
    """
    360-minute coupled 2-node Euler integration (dt = 1 min) for (T_vial, T_pack),
    incorporating 0°C latent-heat phase change for both melting ice packs and
    freezing cool-water packs.
    """
    t_pack = initial_pack_c
    t_vial = initial_vial_c
    melt_rem = LATENT_MELT_BUDGET_C if initial_pack_c <= 0.0 else 0.0
    freeze_rem = LATENT_FREEZE_BUDGET_C if initial_pack_c > 0.0 else 0.0

    trajectory: list[tuple[int, float, float]] = []

    for minute in range(duration_minutes + 1):
        if minute > 0:
            # 1. Pack node ODE step
            d_pack = (
                -DEFAULT_K_WALL * (t_pack - ambient_c)
                - DEFAULT_ALPHA_PACK_VIAL * (t_pack - t_vial)
            )
            prop_pack = t_pack + d_pack

            # Latent heat plateau at 0°C (melting ice or freezing water pack)
            if d_pack > 0 and prop_pack >= 0.0 and t_pack <= 0.0 and melt_rem > 0.0:
                heat_in = prop_pack
                if melt_rem >= heat_in:
                    melt_rem -= heat_in
                    t_pack = 0.0
                else:
                    t_pack = heat_in - melt_rem
                    melt_rem = 0.0
            elif d_pack < 0 and prop_pack <= 0.0 and t_pack >= 0.0 and freeze_rem > 0.0:
                heat_out = -prop_pack
                if freeze_rem >= heat_out:
                    freeze_rem -= heat_out
                    t_pack = 0.0
                else:
                    t_pack = -(heat_out - freeze_rem)
                    freeze_rem = 0.0
            else:
                t_pack = prop_pack

            # 2. Vial core node ODE step
            d_vial = (
                -alpha_in * (t_vial - t_pack)
                - DEFAULT_K_VIAL_AMB * (t_vial - ambient_c)
            )
            t_vial = t_vial + d_vial

        trajectory.append((minute, t_vial, t_pack))

    return trajectory


def simulate_carrier_curves(
    ambient_c: float,
    manifest: list[str],
    planned_wait_mins: float = 0.0,
    coolant_mode: str = "ice_pack",
    freezer_temp_c: float = DEFAULT_FREEZER_TEMP_C,
    initial_vial_c: float = DEFAULT_INITIAL_VIAL_C,
    alpha_in: float = DEFAULT_ALPHA_IN,
) -> dict[str, Any]:
    """
    Stage B: Run two parallel 360-minute Euler simulations (Planned vs. Safe Protocol)
    and return 15-minute sampled Recharts points plus freeze-breach diagnostics.
    """
    ambient_c = _validate_finite("ambient_c", ambient_c)
    planned_wait_mins = max(0.0, _validate_finite("planned_wait_mins", planned_wait_mins))
    freezer_temp_c = _validate_finite("freezer_temp_c", freezer_temp_c)
    initial_vial_c = _validate_finite("initial_vial_c", initial_vial_c)
    alpha_in = _validate_finite("alpha_in", alpha_in)

    if alpha_in <= 0:
        raise ValueError("alpha_in must be positive.")

    mode = coolant_mode.strip().lower()
    if mode not in ("ice_pack", "cool_water_pack"):
        raise ValueError("coolant_mode must be 'ice_pack' or 'cool_water_pack'.")

    # Stage A conditioning & manifest analysis
    conditioning = compute_conditioning_minutes(ambient_c, freezer_temp_c=freezer_temp_c)
    vaccines, packing_layout, critical_freeze_c = normalize_manifest(manifest)

    # Apply 35% thermal shield if freeze-safe buffer vials (OPV/BCG/Measles) are present
    buffer_shield_active = len(packing_layout["outer_buffer"]) > 0
    effective_alpha_in = (
        alpha_in * (1.0 - BUFFER_SHIELD_REDUCTION) if buffer_shield_active else alpha_in
    )

    # Initial pack temperatures for Planned vs. Safe protocols
    if mode == "cool_water_pack":
        planned_pack_init_c = COOL_WATER_PACK_TEMP_C
    else:
        planned_pack_init_c = _pack_temp_after_conditioning(
            ambient_c, planned_wait_mins, freezer_temp_c=freezer_temp_c
        )

    if conditioning["subzero_ambient"]:
        safe_coolant_used = "cool_water_pack"
        safe_pack_init_c = COOL_WATER_PACK_TEMP_C
    else:
        safe_coolant_used = "conditioned_ice_pack"
        safe_pack_init_c = 0.0  # Fully conditioned to 0.0°C

    # Run both 360-minute Euler integrations (1-minute steps)
    planned_traj = _run_carrier_ode(
        ambient_c=ambient_c,
        initial_pack_c=planned_pack_init_c,
        alpha_in=effective_alpha_in,
        initial_vial_c=initial_vial_c,
    )
    safe_traj = _run_carrier_ode(
        ambient_c=ambient_c,
        initial_pack_c=safe_pack_init_c,
        alpha_in=effective_alpha_in,
        initial_vial_c=initial_vial_c,
    )

    min_vial_planned = min(p[1] for p in planned_traj)
    min_vial_safe = min(s[1] for s in safe_traj)

    freeze_breach_minute: int | None = None
    if critical_freeze_c is not None:
        for minute, t_vial, _ in planned_traj:
            if t_vial <= critical_freeze_c:
                freeze_breach_minute = minute
                break

    # Sample every 15 minutes: [0, 15, 30, ..., 360] (25 data points)
    sampled_points: list[dict[str, Any]] = []
    for minute in range(0, SIMULATION_MINUTES + 1, SAMPLE_STEP_MINUTES):
        _, p_vial, p_pack = planned_traj[minute]
        _, s_vial, s_pack = safe_traj[minute]
        sampled_points.append(
            {
                "minute": minute,
                "planned_vial_c": round(p_vial, 2),
                "safe_vial_c": round(s_vial, 2),
                "planned_pack_c": round(p_pack, 2),
                "safe_pack_c": round(s_pack, 2),
            }
        )

    return {
        "conditioning": conditioning,
        "manifest": vaccines,
        "critical_freeze_point_c": critical_freeze_c,
        "buffer_shield_active": buffer_shield_active,
        "effective_alpha_in": round(effective_alpha_in, 5),
        "planned_protocol": {
            "coolant_mode": mode,
            "planned_wait_mins": planned_wait_mins,
            "initial_pack_c": round(planned_pack_init_c, 2),
        },
        "safe_protocol": {
            "coolant_mode": safe_coolant_used,
            "required_wait_mins": conditioning["required_wait_mins"],
            "initial_pack_c": round(safe_pack_init_c, 2),
        },
        "min_vial_temp_planned_c": round(min_vial_planned, 2),
        "min_vial_temp_safe_c": round(min_vial_safe, 2),
        "freeze_breach_minute": freeze_breach_minute,
        "packing_layout": packing_layout,
        "sampled_points": sampled_points,
    }
