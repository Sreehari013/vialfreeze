"""
VialFreeze — Unit Tests for Thermal ODE Physics Engine (backend/physics.py)
Verifies all 3 required thermodynamic cases plus buffer-shield & 15-min sampling.
"""

from physics import compute_conditioning_minutes, simulate_carrier_curves


def test_case_a_20c_conditioning_roughly_60_mins() -> None:
    """(a) +20°C ambient from -20°C freezer with k_cond=0.0115 gives ~60 min wait."""
    res = compute_conditioning_minutes(ambient_c=20.0)
    assert res["subzero_ambient"] is False
    assert res["recommended_coolant"] == "conditioned_ice_pack"
    assert res["required_wait_mins"] is not None
    assert 58.0 <= res["required_wait_mins"] <= 62.0, (
        f"Expected ~60 min wait at +20°C, got {res['required_wait_mins']}"
    )
    print(f"[PASS] Case (a): +20°C -> required_wait_mins = {res['required_wait_mins']} min")


def test_case_b_4c_30min_wait_breaches_hepb() -> None:
    """(b) +4°C ambient with 30-min wait breaches -0.5°C freeze kill for HepB."""
    sim = simulate_carrier_curves(
        ambient_c=4.0,
        manifest=["HepB"],
        planned_wait_mins=30.0,
        coolant_mode="ice_pack",
    )
    assert sim["min_vial_temp_planned_c"] < -0.5, (
        f"Expected planned min vial temp < -0.5°C, got {sim['min_vial_temp_planned_c']}"
    )
    assert sim["freeze_breach_minute"] is not None
    assert sim["min_vial_temp_safe_c"] > -0.5, (
        f"Expected safe protocol to protect HepB (> -0.5°C), got {sim['min_vial_temp_safe_c']}"
    )
    # Verify 15-minute sampling [0, 15, 30, ..., 360]
    minutes = [pt["minute"] for pt in sim["sampled_points"]]
    assert minutes == list(range(0, 361, 15))
    print(
        f"[PASS] Case (b): +4°C / 30m wait -> Planned min = {sim['min_vial_temp_planned_c']}°C "
        f"(breach at min {sim['freeze_breach_minute']}), Safe min = {sim['min_vial_temp_safe_c']}°C"
    )


def test_case_c_subzero_ambient_forces_cool_water_packs() -> None:
    """(c) -4°C ambient flags subzero_ambient=True and forces Cool Water Packs."""
    cond = compute_conditioning_minutes(ambient_c=-4.0)
    assert cond["subzero_ambient"] is True
    assert cond["required_wait_mins"] is None
    assert cond["recommended_coolant"] == "cool_water_pack"

    sim = simulate_carrier_curves(
        ambient_c=-4.0,
        manifest=["HepB", "OPV"],
        planned_wait_mins=30.0,
        coolant_mode="ice_pack",
    )
    assert sim["safe_protocol"]["coolant_mode"] == "cool_water_pack"
    assert sim["safe_protocol"]["initial_pack_c"] == 4.0
    assert sim["min_vial_temp_safe_c"] > -0.5
    assert sim["buffer_shield_active"] is True
    assert sim["packing_layout"] == {
        "outer_buffer": ["OPV"],
        "inner_protected": ["HepB"],
    }
    print(
        f"[PASS] Case (c): -4°C -> Cool Water Pack forced; "
        f"Planned min = {sim['min_vial_temp_planned_c']}°C, "
        f"Safe min = {sim['min_vial_temp_safe_c']}°C, Layout = {sim['packing_layout']}"
    )


if __name__ == "__main__":
    test_case_a_20c_conditioning_roughly_60_mins()
    test_case_b_4c_30min_wait_breaches_hepb()
    test_case_c_subzero_ambient_forces_cool_water_packs()
    print("\nAll VialFreeze thermal ODE assertions passed!")
