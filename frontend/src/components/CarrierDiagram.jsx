import React, { useState } from "react";
import { ShieldCheck, Snowflake, AlertTriangle, Info } from "lucide-react";

const FREEZE_SAFE = new Set(["opv", "bcg", "measles"]);

function getPackVisual(coolantMode, packTempC) {
  if (coolantMode === "cool_water_pack" || (packTempC !== null && packTempC >= 2.0)) {
    return {
      fill: "#10b981",
      stroke: "#047857",
      badgeBg: "#ecfdf5",
      badgeText: "#065f46",
      label: "Cool Water Pack",
      tempText: packTempC !== null ? `${packTempC > 0 ? "+" : ""}${packTempC.toFixed(1)}°C` : "+4.0°C", }; } if (packTempC !== null && packTempC < -10.0) { return { fill: "#1d4ed8", stroke: "#1e3a8a", badgeBg: "#eff6ff", badgeText: "#1e3a8a", label: "Deep Frozen Ice Pack", tempText: `${packTempC.toFixed(1)}°C`,
    };
  }
  if (packTempC !== null && packTempC < -0.5) {
    return {
      fill: "#38bdf8",
      stroke: "#0284c7",
      badgeBg: "#f0f9ff",
      badgeText: "#0369a1",
      label: "Icy Frost Risk Pack",
      tempText: `${packTempC.toFixed(1)}°C`, }; } return { fill: "#06b6d4", stroke: "#0e7490", badgeBg: "#ecfeff", badgeText: "#155e75", label: "Conditioned Ice Pack", tempText: packTempC !== null ? `${packTempC.toFixed(1)}°C` : "0.0°C",
  };
}

export default function CarrierDiagram({
  vaccines = [],
  coolantMode = "ice_pack",
  packStartTempC = null,
  minVialTempC = null,
  riskStatus = "GREEN",
  ambientTempC = null,
  hasHeatBreach = false,
}) {
  const [activeZone, setActiveZone] = useState("center");

  const outerBuffer = vaccines.filter((v) => FREEZE_SAFE.has(String(v).trim().toLowerCase()));
  const innerProtected = vaccines.filter((v) => !FREEZE_SAFE.has(String(v).trim().toLowerCase()));

  const normalizedRisk = String(riskStatus || "GREEN").toUpperCase();
  const isDanger =
    innerProtected.length > 0 &&
    (normalizedRisk === "RED" || (minVialTempC !== null && Number(minVialTempC) < 0.0));
  const isAmber = !isDanger && normalizedRisk === "AMBER";

  const resolvedPackTemp =
    packStartTempC !== null && packStartTempC !== undefined
      ? Number(packStartTempC)
      : coolantMode === "cool_water_pack"
      ? 4.0
      : normalizedRisk === "GREEN"
      ? 0.0
      : -18.0;

  const packStyle = getPackVisual(coolantMode, resolvedPackTemp);

  const tooltips = {
    packs: {
      title: `4 Coolant Walls — ${packStyle.label} (${packStyle.tempText})`,
      body:
        coolantMode === "cool_water_pack"
          ? "WHO/UIP Sub-Zero Rule: When outside air is at or below 0.5°C, frozen ice packs cannot warm up. Four +4°C Cool Water Packs release latent heat as they cool, shielding vaccines from sub-zero air."
          : "WHO/UIP Conditioning Rule: All 4 inner walls hold water packs. Frozen packs must sit in open air until liquid droplets rattle inside (~0°C) before closing the carrier.",
    },
    buffer: {
      title: "Outer Buffer Ring — Freeze-Safe Shield Layer",
      body:
        outerBuffer.length > 0
          ? `Freeze-safe vaccines (${outerBuffer.join(", ")}) are placed along the outer coolant walls to absorb radiant cold and reduce heat transfer to the center by ~35%.`
          : "No freeze-safe buffer vaccines (OPV, BCG, Measles) selected. Place a dry cardboard or foam divider between the coolant walls and freeze-sensitive vials.",
    },
    center: {
      title: "Center Protected Pouch — Freeze-Sensitive Core",
      body:
        innerProtected.length > 0
          ? `Freeze-sensitive adsorbed vaccines (${innerProtected.join(", ")}) must stay in the insulated center (+2°C to +8°C). Even one brief dip below their freeze point permanently destroys potency.`
          : "No freeze-sensitive vaccines in this manifest. All selected vaccines are freeze-tolerant.",
    },
  };

  const currentTip = tooltips[activeZone] || tooltips.center;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            1.7 L Vaccine Carrier — Top-Down Packing View
          </h3>
          <p className="text-sm text-slate-500">
            Hover or tap any zone to inspect its WHO/UIP placement rule
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            isDanger
              ? "bg-red-50 text-red-700 border-red-200"
              : isAmber
              ? "bg-amber-50 text-amber-800 border-amber-200"
              : "bg-emerald-50 text-emerald-700 border-emerald-200"
          }`}
        >
          {isDanger ? (
            <>
              <Snowflake className="w-3.5 h-3.5" /> {hasHeatBreach ? "Heat Risk (> +8°C)" : "Freeze Risk in Core"}
            </>
          ) : isAmber ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5" /> Marginal Buffer
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5" /> Core Thermally Safe
            </>
          )}
        </span>
      </div>

      {/* Responsive Interactive SVG */}
      <div className="w-full max-w-[440px] mx-auto my-1">
        <svg
          viewBox="0 0 460 406"
          className="w-full h-auto select-none"
          role="img"
          aria-label="Top-down 1.7L vaccine carrier thermal packing diagram"
        >
          {/* Outer Insulated Carrier Shell */}
          <rect
            x="14"
            y="14"
            width="432"
            height="362"
            rx="28"
            fill="#eff6ff"
            stroke="#1e40af"
            strokeWidth="4"
          />
          <rect
            x="26"
            y="26"
            width="408"
            height="338"
            rx="20"
            fill="#f8fafc"
            stroke="#94a3b8"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />

          {/* 4 Coolant Packs (Top, Right, Bottom, Left) */}
          <g
            className="cursor-pointer transition-opacity hover:opacity-90"
            onMouseEnter={() => setActiveZone("packs")}
            onClick={() => setActiveZone("packs")}
          >
            {/* Pack 1 — Top */}
            <rect
              x="98"
              y="36"
              width="264"
              height="40"
              rx="10"
              fill={packStyle.fill}
              stroke={packStyle.stroke}
              strokeWidth="2"
            />
            <text x="195" y="61" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="700">
              Pack 1
            </text>
            <rect x="242" y="44" width="66" height="24" rx="12" fill={packStyle.badgeBg} />
            <text x="275" y="60" textAnchor="middle" fill={packStyle.badgeText} fontSize="11.5" fontWeight="700">
              {packStyle.tempText}
            </text>

            {/* Pack 3 — Bottom */}
            <rect
              x="98"
              y="314"
              width="264"
              height="40"
              rx="10"
              fill={packStyle.fill}
              stroke={packStyle.stroke}
              strokeWidth="2"
            />
            <text x="195" y="339" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="700">
              Pack 3
            </text>
            <rect x="242" y="322" width="66" height="24" rx="12" fill={packStyle.badgeBg} />
            <text x="275" y="338" textAnchor="middle" fill={packStyle.badgeText} fontSize="11.5" fontWeight="700">
              {packStyle.tempText}
            </text>

            {/* Pack 4 — Left */}
            <rect
              x="36"
              y="88"
              width="48"
              height="214"
              rx="10"
              fill={packStyle.fill}
              stroke={packStyle.stroke}
              strokeWidth="2"
            />
            <g transform="rotate(-90 60 195)">
              <text x="25" y="200" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="700">
                Pack 4
              </text>
              <rect x="72" y="183" width="66" height="24" rx="12" fill={packStyle.badgeBg} />
              <text x="105" y="199" textAnchor="middle" fill={packStyle.badgeText} fontSize="11.5" fontWeight="700">
                {packStyle.tempText}
              </text>
            </g>

            {/* Pack 2 — Right */}
            <rect
              x="376"
              y="88"
              width="48"
              height="214"
              rx="10"
              fill={packStyle.fill}
              stroke={packStyle.stroke}
              strokeWidth="2"
            />
            <g transform="rotate(90 400 195)">
              <text x="365" y="200" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="700">
                Pack 2
              </text>
              <rect x="412" y="183" width="66" height="24" rx="12" fill={packStyle.badgeBg} />
              <text x="445" y="199" textAnchor="middle" fill={packStyle.badgeText} fontSize="11.5" fontWeight="700">
                {packStyle.tempText}
              </text>
            </g>
          </g>

          {/* Outer Buffer Ring */}
          <g
            className="cursor-pointer"
            onMouseEnter={() => setActiveZone("buffer")}
            onClick={() => setActiveZone("buffer")}
          >
            <rect
              x="96"
              y="88"
              width="268"
              height="214"
              rx="18"
              fill={outerBuffer.length > 0 ? "#f0f9ff" : "#fffbeb"}
              stroke={outerBuffer.length > 0 ? "#0284c7" : "#d97706"}
              strokeWidth={activeZone === "buffer" ? "3" : "2"}
              strokeDasharray="6 4"
            />
            <text
              x="230"
              y="108"
              textAnchor="middle"
              fill={outerBuffer.length > 0 ? "#0369a1" : "#92400e"}
              fontSize="11.5"
              fontWeight="700"
            >
              {outerBuffer.length > 0
                ? `OUTER BUFFER SHIELD: ${outerBuffer.join(" • ")}`
                : "NO BUFFER VIALS — USE DRY FOAM / CARDBOARD"}
            </text>
          </g>

          {/* Center Protected Pouch */}
          <g
            className="cursor-pointer"
            onMouseEnter={() => setActiveZone("center")}
            onClick={() => setActiveZone("center")}
          >
            {/* Pulsing Danger Halo when RED */}
            {isDanger && (
              <rect
                x="126"
                y="124"
                width="208"
                height="156"
                rx="18"
                fill="none"
                stroke="#dc2626"
                strokeWidth="5"
                opacity="0.45"
                className="animate-pulse"
              />
            )}

            <rect
              x="134"
              y="132"
              width="192"
              height="140"
              rx="14"
              fill={isDanger ? "#fef2f2" : isAmber ? "#fffbeb" : "#ecfdf5"}
              stroke={isDanger ? "#dc2626" : isAmber ? "#d97706" : "#059669"}
              strokeWidth={activeZone === "center" ? "3" : "2"}
            />

            <text
              x="230"
              y="156"
              textAnchor="middle"
              fill={isDanger ? "#991b1b" : isAmber ? "#92400e" : "#065f46"}
              fontSize="11.5"
              fontWeight="800"
            >
              CENTER PROTECTED POUCH
            </text>

            <text
              x="230"
              y="186"
              textAnchor="middle"
              fill={isDanger ? "#b91c1c" : "#0f172a"}
              fontSize="14"
              fontWeight="700"
            >
              {innerProtected.length > 0
                ? innerProtected.slice(0, 3).join(", ") + (innerProtected.length > 3 ? "…" : "")
                : "No Freeze-Sensitive Vials"}
            </text>

            {/* Predicted Lowest Core Temp Pill */}
            <rect
              x="160"
              y="204"
              width="140"
              height="32"
              rx="16"
              fill={isDanger ? "#dc2626" : isAmber ? "#d97706" : "#059669"}
            />
            <text x="230" y="225" textAnchor="middle" fill="#ffffff" fontSize="13.5" fontWeight="800">
              {minVialTempC !== null && minVialTempC !== undefined
                ? `Core Min: ${Number(minVialTempC).toFixed(1)}°C`
                : "Awaiting Check"}
            </text>

            <text
              x="230"
              y="256"
              textAnchor="middle"
              fill={isDanger ? "#991b1b" : "#475569"}
              fontSize="9.5"
              fontWeight="700"
            >
              {isDanger
                ? hasHeatBreach
                  ? "HEAT WARNING - EXCEEDS +8°C"
                  : "FROST WARNING - DO NOT PACK"
                : isAmber
                ? "MARGINAL - WAIT LONGER"
                : "SAFE (+2°C TO +8°C TARGET)"}
            </text>
          </g>

          {/* Ambient Air Tag (Bottom Corner) */}
          {ambientTempC !== null && ambientTempC !== undefined && (
            <text x="230" y="396" textAnchor="middle" fill="#475569" fontSize="11" fontWeight="600">
              Outside Ambient Air: {Number(ambientTempC).toFixed(1)}°C
            </text>
          )}
        </svg>
      </div>

      {/* Interactive Tooltip Box */}
      <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-slate-900">{currentTip.title}</p>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
              {currentTip.body}
            </p>
          </div>
        </div>
      </div>

      {/* Pack Color Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#1d4ed8]" /> &lt;-10°C Frozen
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#38bdf8]" /> -10°C to -0.5°C Frost
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#06b6d4]" /> 0°C Conditioned
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#10b981]" /> +4°C Cool Water
        </span>
      </div>
    </div>
  );
}
