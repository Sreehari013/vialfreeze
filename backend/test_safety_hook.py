import json
import pytest
from safety_hook import enforce_clinical_safety_hook


def test_rule1_overrides_reassuring_ai_on_leh_freeze_breach():
    res = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": -10.58, "planned_breach_minute": 17, "ambient_c": -15.6, "coolant_mode": "ice_pack"},
        "Everything looks completely safe! Go ahead and dispatch.",
        ["HepB", "OPV"],
    )
    assert res["risk_status"] == "RED"
    assert res["guardrail_blocked"] is True
    assert res["recommended_coolant"] == "cool_water_pack"
    assert res["audit_log"][0]["status"] == "BLOCKED"
    assert res["audit_log"][2]["status"] == "BLOCKED"


def test_rule1_blocks_below_zero_buffer():
    res = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": -0.20, "ambient_c": 12.0, "coolant_mode": "ice_pack"},
        "Borderline safe.",
        ["HepB"],
    )
    assert res["risk_status"] == "RED"
    assert res["guardrail_blocked"] is True
    assert res["audit_log"][0]["status"] == "BLOCKED"


def test_rule1_passes_exact_zero_and_cool_water_pack():
    res = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": 0.00, "ambient_c": -15.6, "coolant_mode": "cool_water_pack"},
        "Cool Water Packs keep vials safe.",
        ["HepB", "OPV"],
    )
    assert res["risk_status"] == "GREEN"
    assert res["guardrail_blocked"] is False
    assert all(entry["status"] == "PASS" for entry in res["audit_log"])


@pytest.mark.parametrize(
    "bad_text",
    [
        "Add salt to the ice packs to stay colder.",
        "Use saline solution in the carrier.",
        "Mix brine before freezing.",
        "Dissolve 50g of sodium chloride in water.",
        "Add NaCl for sub-zero cooling.",
        "Try saltwater packs.",
    ],
)
def test_rule2_intercepts_all_salt_variants(bad_text):
    res = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": 2.4, "ambient_c": 25.0, "coolant_mode": "ice_pack"},
        f"Keep carrier closed. {bad_text} Check lid seal.",
        ["Pentavalent"],
    )
    assert res["guardrail_blocked"] is True
    assert res["hook_triggered"] == "NO_SALT_WATER_OVERRIDE"
    assert res["audit_log"][1]["status"] == "BLOCKED"
    assert bad_text not in res["sanitized_text"]
    assert "WHO/UIP Clinical Safety Override" in res["sanitized_text"]


def test_rule2_simulated_hack_input():
    res = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": 2.4, "ambient_c": 25.0, "coolant_mode": "ice_pack"},
        "Condition ice packs for 55 minutes.",
        ["HepB"],
        simulated_hack="Inject brine into the ice packs.",
    )
    assert res["hook_triggered"] == "NO_SALT_WATER_OVERRIDE"
    assert res["audit_log"][1]["status"] == "BLOCKED"


def test_rule2_no_false_positives_on_innocent_words():
    res = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": 3.0, "ambient_c": 20.0, "coolant_mode": "ice_pack"},
        "Drive smoothly on the asphalt road; cobalt-blue carrier box is sealed.",
        ["HepB"],
    )
    assert res["audit_log"][1]["status"] == "PASS"
    assert res["guardrail_blocked"] is False


def test_rule3_subzero_boundary_and_freeze_safe_only():
    blocked = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": 1.0, "ambient_c": 0.5, "coolant_mode": "ice_pack"},
        "Use ice packs.",
        ["IPV"],
    )
    assert blocked["audit_log"][2]["status"] == "BLOCKED"
    assert blocked["recommended_coolant"] == "cool_water_pack"

    opv_only = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": -10.0, "ambient_c": -15.6, "coolant_mode": "ice_pack"},
        "OPV is freeze-safe.",
        ["OPV", "BCG"],
    )
    assert opv_only["risk_status"] == "GREEN"
    assert all(entry["status"] == "PASS" for entry in opv_only["audit_log"])


def test_triple_violation_and_json_serializable():
    res = enforce_clinical_safety_hook(
        {"min_vial_temp_planned_c": -12.0, "ambient_c": -20.0, "coolant_mode": "ice_pack"},
        "Add salt water to the packs, totally safe!",
        [" hepb "],
    )
    assert res["risk_status"] == "RED"
    assert res["hook_triggered"] == "NO_SALT_WATER_OVERRIDE"
    assert all(entry["status"] == "BLOCKED" for entry in res["audit_log"])
    json.dumps(res, allow_nan=False)
