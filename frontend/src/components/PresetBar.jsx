import React from "react";
import { Snowflake, CloudFog, Mountain, Sparkles } from "lucide-react";

export const WINTER_PRESETS = [
  {
    id: "shimla-crisis",
    title: "Shimla 3°C Winter Dawn",
    subtitle: "Simulated • 30min habit • HepB + Penta + OPV",
    badge: "Test Case (3°C)",
    badgeColor: "bg-red-50 text-red-700 border-red-200",
    icon: Snowflake,
    params: {
      location: "Shimla",
      latitude: 31.1048,
      longitude: 77.1734,
      override_temp_c: 3.0,
      planned_wait_mins: 30,
      freezer_temp_c: -20.0,
      coolant_mode: "ice_pack",
      vaccines: ["HepB", "Pentavalent", "OPV"],
    },
  },
  {
    id: "gorakhpur-fog",
    title: "Gorakhpur 8°C Fog Morning",
    subtitle: "Simulated • 45min habit • IPV + DPT + BCG",
    badge: "Test Case (8°C)",
    badgeColor: "bg-amber-50 text-amber-800 border-amber-200",
    icon: CloudFog,
    params: {
      location: "Gorakhpur",
      latitude: 26.7606,
      longitude: 83.3732,
      override_temp_c: 8.0,
      planned_wait_mins: 45,
      freezer_temp_c: -20.0,
      coolant_mode: "ice_pack",
      vaccines: ["IPV", "DPT", "BCG"],
    },
  },
  {
    id: "leh-subzero",
    title: "Leh, Ladakh Clinic",
    subtitle: "Live Open-Meteo • Frozen packs • HepB + OPV",
    badge: "Live Weather",
    badgeColor: "bg-blue-50 text-blue-700 border-blue-200",
    icon: Mountain,
    params: {
      location: "Leh",
      latitude: 34.1526,
      longitude: 77.5771,
      override_temp_c: null,
      planned_wait_mins: 0,
      freezer_temp_c: -20.0,
      coolant_mode: "ice_pack",
      vaccines: ["HepB", "OPV"],
    },
  },
];

export default function PresetBar({ activePresetId, onSelectPreset, loading }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-700" />
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            One-Click India Winter Scenarios
          </h2>
        </div>
        <span className="text-xs text-slate-500">
          Pick a scenario or enter any custom clinic location below
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {WINTER_PRESETS.map((preset) => {
          const Icon = preset.icon;
          const isActive = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={loading}
              onClick={() => onSelectPreset(preset)}
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer disabled:opacity-60 ${
                isActive
                  ? "bg-blue-50/70 border-blue-600 ring-2 ring-blue-600/20"
                  : "bg-slate-50/70 border-slate-200 hover:border-blue-400 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                  {preset.title}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${preset.badgeColor}`}
                >
                  {preset.badge}
                </span>
              </div>
              <p className="text-xs text-slate-600">{preset.subtitle}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
