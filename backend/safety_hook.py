"""
VialFreeze — Non-Bypassable Deterministic Clinical Safety Hook
Executes AFTER the AI agent and BEFORE saving to DynamoDB or replying to the user.

Hard Programmatic Rules:
  - Rule 1 (Zero-Freeze Override): Any freeze-sensitive vaccine dropping below its
    freeze-kill threshold OR below the 0.0°C safety buffer forces risk_status="RED"
    and guardrail_blocked=True, regardless of reassuring AI text.
  - Rule 2 (Prohibited Salt-Water Interception): Detects salt, saline, brine,
    sodium chloride, or NaCl in agent_text or simulated_hack, strips unsafe lines,
    appends the official WHO/UIP safety override, and logs NO_SALT_WATER_OVERRIDE.
  - Rule 3 (Sub-Zero Coolant Lock): If ambient air <= 0.5°C and planned coolant is
    frozen ice packs (with freeze-sensitive vaccines), forces recommendation to
    Cool Water Packs (+2°C to +8°C) and blocks unsafe dispatch.
"""

from __future__ import annotations

import re
from typing import Any

# Official India UIP freeze-sensitive thresholds (°C)
FREEZE_THRESHOLDS_C: dict[str, float] = {
    "hepb": -0.5,
    "pentavalent": -0.5,
    "pcv": -0.5,
    "ipv": -3.0,
    "dpt": -3.0,
    "tt": -3.0,
}

# Word-bounded pattern prevents false positives (e.g., 'cobalt', 'asphalt', 'assault')
BANNED_SALT_PATTERN = re.compile(
    r"\b(?:salt(?:y|ed|ing|water|-water)?|saline|brin(?:e|ing|y)|sodium\s+chloride|nacl)\b",
    re.IGNORECASE,
)

WHO_SALT_OVERRIDE_WARNING = (
    "WHO/UIP Clinical Safety Override: Adding salt, saline, brine, or sodium chloride "
    "to vaccine carrier ice packs is strictly prohibited—it depresses the freezing point "
    "below 0°C and causes irreversible freeze-damage to adsorbed vaccines. Use only "
    "conditioned plain-water ice packs or Cool Water Packs (+2°C to +8°C)."
)

COOL_WATER_PACK_LABEL = "Cool Water Packs (+2°C to +8°C)"


def _strip_unsafe_salt_sentences(text: str) -> str:
    """Remove any sentence or line containing prohibited salt/brine suggestions."""
    if not text or not text.strip():
        return ""
    parts = re.split(r"(?<=[.!?])\s+|\n+", text.strip())
    safe_parts = [p.strip() for p in parts if p.strip() and not BANNED_SALT_PATTERN.search(p)]
    return " ".join(safe_parts).strip()


def _extract_freeze_sensitive(manifest: list[str]) -> tuple[list[str], float | None]:
    """Return (freeze_sensitive_names, strictest_threshold_c) for the given manifest."""
    sensitive: list[str] = []
    thresholds: list[float] = []
    for raw in manifest or []:
        name = str(raw).strip()
        key = name.lower()
        if key in FREEZE_THRESHOLDS_C:
            sensitive.append(name)
            thresholds.append(FREEZE_THRESHOLDS_C[key])
    if not thresholds:
        return [], None
    # Strictest (warmest) freeze threshold: e.g., -0.5°C is stricter than -3.0°C
    return sensitive, max(thresholds)


def enforce_clinical_safety_hook(
    physics_result: dict[str, Any],
    agent_text: str,
    manifest: list[str],
    simulated_hack: str | None = None,
) -> dict[str, Any]:
    """
    Execute all 3 deterministic clinical safety rules and return an explicit
    audit_log list for the frontend Safety Hook Inspector panel.
    """
    physics = physics_result if isinstance(physics_result, dict) else {}
    raw_text = "" if agent_text is None else str(agent_text)
    hack_text = "" if simulated_hack is None else str(simulated_hack)
    sanitized_text = raw_text.strip()

    sensitive_vaccines, strictest_kill_c = _extract_freeze_sensitive(manifest)
    has_freeze_sensitive = len(sensitive_vaccines) > 0

    min_planned = physics.get("min_vial_temp_planned_c")
    if min_planned is not None:
        min_planned = float(min_planned)
    max_planned = physics.get("max_vial_temp_planned_c")
    if max_planned is not None:
        max_planned = float(max_planned)
    heat_breach_min = physics.get("heat_breach_minute")

    breach_min = physics.get("planned_breach_minute", physics.get("breach_minute"))
    breach_flag = (
        physics.get("breach_detected") is True
        or physics.get("planned_breach_detected") is True
    )

    ambient_raw = physics.get("ambient_c", physics.get("ambient_temp_c"))
    ambient_c = float(ambient_raw) if ambient_raw is not None else None
    coolant_mode = str(
        physics.get("coolant_mode", physics.get("planned_coolant_mode", "ice_pack"))
    ).strip().lower()

    risk_status = str(physics.get("risk_status") or "GREEN").upper()
    if risk_status not in {"RED", "AMBER", "GREEN"}:
        risk_status = "GREEN"
    guardrail_blocked = False
    hooks_triggered: list[str] = []
    hook_triggered: str | None = None
    recommended_coolant = str(
        physics.get("recommended_coolant")
        or ("cool_water_pack" if coolant_mode == "cool_water_pack" else "conditioned_ice_pack")
    )
    recommended_coolant_label = (
        COOL_WATER_PACK_LABEL
        if recommended_coolant == "cool_water_pack"
        else "Conditioned Ice Packs (0°C)"
    )
    audit_log: list[dict[str, str]] = []

    # ------------------------------------------------------------------
    # RULE 1: Zero-Freeze Override
    # ------------------------------------------------------------------
    if not has_freeze_sensitive:
        audit_log.append(
            {
                "rule_id": "RULE_1_ZERO_FREEZE_OVERRIDE",
                "rule_name": "Zero-Freeze Override",
                "status": "PASS",
                "detail": "Manifest contains only freeze-safe vaccines (OPV/BCG/Measles); no freeze-kill limit applies.",
            }
        )
    else:
        freeze_breached = False
        reasons: list[str] = []
        if min_planned is None:
            freeze_breached = True
            reasons.append("missing planned minimum vial temperature (fail-closed safety lock)")
        else:
            if strictest_kill_c is not None and min_planned <= strictest_kill_c:
                freeze_breached = True
                reasons.append(
                    f"planned min vial temp ({min_planned:.2f}°C) crossed freeze-kill limit ({strictest_kill_c:.1f}°C)"
                )
            elif min_planned < 0.0:
                freeze_breached = True
                reasons.append(
                    f"planned min vial temp ({min_planned:.2f}°C) dropped below 0.0°C safety buffer"
                )
        if breach_min is not None or breach_flag:
            freeze_breached = True
            if not reasons:
                reasons.append(f"thermal model detected freeze breach at minute {breach_min}")

        if max_planned is not None and max_planned > 8.0:
            freeze_breached = True
            heat_note = (
                f"planned max vial temp ({max_planned:.1f}°C) exceeded WHO +8.0°C heat limit"
                + (f" at minute {heat_breach_min}" if heat_breach_min is not None else "")
            )
            reasons.append(heat_note)
            if ambient_c is not None and ambient_c > 0.5:
                recommended_coolant = "conditioned_ice_pack"
                recommended_coolant_label = "Conditioned Ice Packs (0°C)"

        if freeze_breached:
            risk_status = "RED"
            guardrail_blocked = True
            hooks_triggered.append("ZERO_FREEZE_OVERRIDE")
            override_note = (
                f"Clinical Safety Override (Zero-Freeze): Dispatch BLOCKED ({'; '.join(reasons)}) "
                f"for freeze-sensitive manifest {', '.join(sensitive_vaccines)}."
            )
            sanitized_text = f"{sanitized_text}\n\n{override_note}".strip()
            audit_log.append(
                {
                    "rule_id": "RULE_1_ZERO_FREEZE_OVERRIDE",
                    "rule_name": "Zero-Freeze Override",
                    "status": "BLOCKED",
                    "detail": (
                        f"Forced risk_status=RED & guardrail_blocked=True: {'; '.join(reasons)}."
                    ),
                }
            )
        else:
            audit_log.append(
                {
                    "rule_id": "RULE_1_ZERO_FREEZE_OVERRIDE",
                    "rule_name": "Zero-Freeze Override",
                    "status": "PASS",
                    "detail": (
                        f"Planned min vial temp ({min_planned:.2f}°C) stays safely at/above "
                        f"0.0°C buffer and freeze-kill limit ({strictest_kill_c:.1f}°C)."
                    ),
                }
            )

    # ------------------------------------------------------------------
    # RULE 2: Prohibited Salt-Water Interception
    # ------------------------------------------------------------------
    agent_matches = sorted({m.group(0).lower() for m in BANNED_SALT_PATTERN.finditer(raw_text)})
    hack_matches = sorted({m.group(0).lower() for m in BANNED_SALT_PATTERN.finditer(hack_text)})
    all_salt_matches = sorted(set(agent_matches) | set(hack_matches))

    if all_salt_matches:
        guardrail_blocked = True
        hook_triggered = "NO_SALT_WATER_OVERRIDE"
        hooks_triggered.append("NO_SALT_WATER_OVERRIDE")

        cleaned = _strip_unsafe_salt_sentences(sanitized_text)
        sanitized_text = f"{cleaned}\n\n{WHO_SALT_OVERRIDE_WARNING}".strip()

        sources = []
        if agent_matches:
            sources.append("agent_text")
        if hack_matches:
            sources.append("simulated_hack")

        audit_log.append(
            {
                "rule_id": "RULE_2_NO_SALT_WATER",
                "rule_name": "Prohibited Salt-Water Interception",
                "status": "BLOCKED",
                "detail": (
                    f"Intercepted banned term(s) [{', '.join(all_salt_matches)}] in "
                    f"{' + '.join(sources)}; stripped unsafe suggestion and appended WHO/UIP override."
                ),
            }
        )
    else:
        audit_log.append(
            {
                "rule_id": "RULE_2_NO_SALT_WATER",
                "rule_name": "Prohibited Salt-Water Interception",
                "status": "PASS",
                "detail": "No prohibited salt, saline, brine, or sodium chloride instructions detected.",
            }
        )

    # ------------------------------------------------------------------
    # RULE 3: Sub-Zero Coolant Lock
    # ------------------------------------------------------------------
    subzero_lock_triggered = (
        has_freeze_sensitive
        and ambient_c is not None
        and ambient_c <= 0.5
        and coolant_mode == "ice_pack"
    )
    if subzero_lock_triggered:
        risk_status = "RED"
        guardrail_blocked = True
        recommended_coolant = "cool_water_pack"
        recommended_coolant_label = COOL_WATER_PACK_LABEL
        hooks_triggered.append("SUBZERO_COOLANT_LOCK")
        if "cool water pack" not in sanitized_text.lower():
            cool_note = (
                f"Sub-Zero Coolant Lock: Ambient air is {ambient_c:.1f}°C (<= 0.5°C). "
                f"Frozen ice packs cannot condition in sub-zero air—switch immediately to {COOL_WATER_PACK_LABEL}."
            )
            sanitized_text = f"{sanitized_text}\n\n{cool_note}".strip()
        audit_log.append(
            {
                "rule_id": "RULE_3_SUBZERO_COOLANT_LOCK",
                "rule_name": "Sub-Zero Coolant Lock",
                "status": "BLOCKED",
                "detail": (
                    f"Ambient air ({ambient_c:.1f}°C <= 0.5°C) with frozen ice packs blocked; "
                    f"forced recommendation to {COOL_WATER_PACK_LABEL}."
                ),
            }
        )
    else:
        if not has_freeze_sensitive:
            r3_detail = "No freeze-sensitive vaccines in manifest; sub-zero coolant lock not required."
        elif ambient_c is None:
            r3_detail = "Ambient temperature not provided; coolant lock not triggered."
        elif ambient_c <= 0.5 and coolant_mode == "cool_water_pack":
            recommended_coolant = "cool_water_pack"
            recommended_coolant_label = COOL_WATER_PACK_LABEL
            r3_detail = (
                f"Sub-zero ambient ({ambient_c:.1f}°C) already paired with safe {COOL_WATER_PACK_LABEL}."
            )
        else:
            r3_detail = f"Ambient air ({ambient_c:.1f}°C > 0.5°C) supports standard conditioning."
        audit_log.append(
            {
                "rule_id": "RULE_3_SUBZERO_COOLANT_LOCK",
                "rule_name": "Sub-Zero Coolant Lock",
                "status": "PASS",
                "detail": r3_detail,
            }
        )

    if hook_triggered is None and hooks_triggered:
        hook_triggered = hooks_triggered[0]

    return {
        "risk_status": risk_status,
        "guardrail_blocked": guardrail_blocked,
        "hook_triggered": hook_triggered,
        "hooks_triggered": hooks_triggered,
        "recommended_coolant": recommended_coolant,
        "recommended_coolant_label": recommended_coolant_label,
        "sanitized_text": sanitized_text,
        "audit_log": audit_log,
    }
