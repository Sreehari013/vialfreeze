import json
from agent import (
    build_uip_packing_plan,
    run_clinical_agent,
    run_thermal_simulation,
)


def test_tool_run_thermal_simulation_leh():
    res = run_thermal_simulation(
        ambient_c=-15.6,
        wait_mins=0.0,
        freezer_temp_c=-20.0,
        coolant_mode="ice_pack",
        vaccines=["HepB", "OPV"],
    )
    assert res["min_vial_temp_planned_c"] < -0.5
    assert res["min_vial_temp_safe_c"] >= 0.0


def test_tool_build_uip_packing_plan_variants():
    mixed = build_uip_packing_plan(["HepB", "OPV"], "RED")
    assert mixed["outer_buffer"] == ["OPV"]
    assert mixed["inner_protected"] == ["HepB"]
    assert "WHO Shake Test" in mixed["shake_test_verification"]

    no_buffer = build_uip_packing_plan(["HepB"], "RED")
    assert "cardboard/foam" in no_buffer["vial_layering"]

    opv_only = build_uip_packing_plan(["OPV", "BCG"], "GREEN")
    assert "not required" in opv_only["shake_test_verification"]


def test_agent_deterministic_fallback_leh_red():
    out = run_clinical_agent(
        weather={"location": "Leh, Ladakh, India", "ambient_temp_c": -15.6, "latitude": 34.15, "longitude": 77.57},
        physics_result={"min_vial_temp_planned_c": -10.58, "required_wait_mins": None, "recommended_coolant": "cool_water_pack"},
        vaccines=["HepB", "OPV"],
        risk_status="RED",
        coolant_mode="ice_pack",
        use_bedrock=False,
    )
    assert out["agent_mode"] == "deterministic-fallback"
    assert "HOLD DISPATCH" in out["advisory_text"]
    assert "Cool Water Packs" in out["advisory_text"]
    assert "**Action Now:**" in out["advisory_text"]
    assert "**Vial Layering:**" in out["advisory_text"]
    assert "**Shake-Test Verification:**" in out["advisory_text"]
    assert len(out["agent_trace"]) >= 1
    assert out["agent_trace"][0]["tool"] == "build_uip_packing_plan"
    json.dumps(out, allow_nan=False)


def test_agent_min_sec_formatting_shimla_red():
    out = run_clinical_agent(
        weather={"location": "Shimla, HP", "ambient_temp_c": 4.0},
        physics_result={"min_vial_temp_planned_c": -5.50, "required_wait_mins": 82.93, "recommended_coolant": "conditioned_ice_pack"},
        vaccines=["HepB"],
        risk_status="RED",
        coolant_mode="ice_pack",
        use_bedrock=False,
    )
    assert "82 min 56 sec" in out["advisory_text"]
    assert "82.93" not in out["advisory_text"]


def test_agent_green_cool_water_pack():
    out = run_clinical_agent(
        weather={"location": "Leh, Ladakh, India", "ambient_temp_c": -15.6},
        physics_result={"min_vial_temp_planned_c": 0.06, "required_wait_mins": None, "recommended_coolant": "cool_water_pack"},
        vaccines=["HepB", "OPV"],
        risk_status="GREEN",
        coolant_mode="cool_water_pack",
        use_bedrock=False,
    )
    assert "CLEARED TO PACK" in out["advisory_text"]
    assert "Clear to pack" in out["advisory_short"]
