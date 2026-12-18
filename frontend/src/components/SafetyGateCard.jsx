import React from "react";
import { ShieldAlert, ShieldCheck, Clock, ArrowRight, RefreshCw } from "lucide-react";

function formatMinSec(mins) {
  if (mins === null || mins === undefined || Number.isNaN(Number(mins)) || Number(mins) <= 0) {
    return "0 min";
  }
  const totalSec = Math.round(Number(mins) * 60);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s} sec`;
  if (s === 0) return `${m} min`;
  return `${m} min ${s} sec`;
}

export default function SafetyGateCard({
  riskStatus = "GREEN",
  ambientTempC = null,
  requiredWaitMins = null,
  recommendedCoolant = "conditioned_ice_pack",
  coolantMode = "ice_pack",
  location = "",
  onApplySafeCounterfactual,
  loading = false,
  hasHeatBreach = false,
  maxVialTempC = null,
}) {
  const status = String(riskStatus || "GREEN").toUpperCase();
  const isRed = status === "RED";
  const isAmber = status === "AMBER";
  const needsCoolWater =
    recommendedCoolant === "cool_water_pack" ||
    (ambientTempC !== null && Number(ambientTempC) <= 0.5);

  const waitLabel = formatMinSec(requiredWaitMins);

  const theme = isRed
    ? {
        box: "bg-red-50/90 border-red-300",
        badge: "bg-red-600 text-white",
        title: "RED — DISPATCH LOCKED",
        headline: hasHeatBreach
          ? `Cool Water Packs overheat past +8°C (peak ${Number(maxVialTempC).toFixed(1)}°C) in warm weather—switch to Conditioned Ice Packs (0°C).`
          : needsCoolWater
          ? "Frozen ice packs will freeze-damage vials in sub-zero air."
          : "Planned warming time is too short—vials will freeze during transit.",
        ctaLabel: hasHeatBreach
          ? `Switch to Conditioned Ice Packs (${waitLabel})`
          : needsCoolWater
          ? "Switch to Cool Water Packs (+4°C)"
          : `Apply Safe Conditioning Wait (${waitLabel})`,
        ctaClass: "bg-red-600 hover:bg-red-700 text-white",
      }
    : isAmber
    ? {
        box: "bg-amber-50/90 border-amber-300",
        badge: "bg-amber-500 text-white",
        title: "AMBER — WAIT LONGER",
        headline: "Temperature margin is tight—extend open-air conditioning before packing.",
        ctaLabel: `Apply Safe Conditioning Wait (${waitLabel})`,
        ctaClass: "bg-amber-600 hover:bg-amber-700 text-white",
      }
    : {
        box: "bg-emerald-50/90 border-emerald-300",
        badge: "bg-emerald-600 text-white",
        title: "GREEN — SAFE TO DISPATCH",
        headline:
          coolantMode === "cool_water_pack" || needsCoolWater
            ? `Cool Water Packs (+2°C to +8°C) protect all vials across the 6-hour route${
                location ? ` in ${location}` : ""
              }.`
            : `Conditioned ice packs keep all vials safely above freezing across the 6-hour route${
                location ? ` in ${location}` : ""
              }.`,
        ctaLabel: null,
        ctaClass: "",
      };

  return (
    <div className={`rounded-2xl border-2 p-5 sm:p-6 shadow-sm ${theme.box}`}>
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-extrabold tracking-wide ${theme.badge}`}
            >
              {isRed ? (
                <ShieldAlert className="w-4 h-4" />
              ) : isAmber ? (
                <Clock className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              {theme.title}
            </span>

            {coolantMode !== "cool_water_pack" &&
              !needsCoolWater &&
              requiredWaitMins !== null &&
              Number(requiredWaitMins) > 0 && (
                <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-slate-800 bg-white/80 border border-slate-200 px-3 py-1 rounded-full">
                  <Clock className="w-3.5 h-3.5 text-blue-700" />
                  Required Wait Time: {waitLabel}
                </span>
              )}
          </div>

          <p className="text-sm sm:text-base font-semibold text-slate-900 leading-snug pt-0.5">
            {theme.headline}
          </p>
        </div>

        {theme.ctaLabel && (
          <button
            type="button"
            disabled={loading}
            onClick={onApplySafeCounterfactual}
            className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm sm:text-base font-bold shadow-sm transition-all cursor-pointer shrink-0 disabled:opacity-60 ${theme.ctaClass}`}
          >
            {loading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
            {theme.ctaLabel}
          </button>
        )}
      </div>
    </div>
  );
}
