import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';

export default function ThermalChart({
  sampledPoints,
  criticalFreezePoint = -0.5,
  curvesMatch = false,
}) {
  if (!sampledPoints || sampledPoints.length === 0) return null;

  const allTemps = sampledPoints.flatMap((p) => [p.planned_vial_c, p.safe_vial_c]);
  const minY = Math.floor(Math.min(-10, ...allTemps) / 2) * 2 - 2;
  const maxY = Math.ceil(Math.max(10, ...allTemps) / 2) * 2 + 2;
  const yTicks = [];
  for (let t = minY; t <= maxY; t += 2) {
    yTicks.push(t);
  }

  return (
    <div className="w-full bg-white border border-blue-100 rounded-2xl shadow-sm p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-slate-900">
            6-Hour Vaccine Vial Temperature Forecast
          </h3>
          <p className="text-sm text-slate-600 mt-0.5">
            {curvesMatch
              ? 'Your current plan already matches VialFreeze’s Safe Plan (both curves overlap).'
              : 'Compare Your Plan (dashed dark yellow) against the Safe Plan (solid green).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm font-medium">
          <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 px-3 py-1 rounded-full border border-emerald-200">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Ideal Band (+2°C to +8°C)
          </span>
          <span className="inline-flex items-center gap-1.5 bg-rose-50 text-rose-800 px-3 py-1 rounded-full border border-rose-200">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            Freeze Zone (Below 0°C)
          </span>
        </div>
      </div>

      <div className="w-full h-80 sm:h-96">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={sampledPoints} margin={{ top: 16, right: 24, left: -2, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              dataKey="minute"
              stroke="#64748b"
              tick={{ fontSize: 13, fill: '#334155' }}
              tickFormatter={(m) => `${m}m`}
            />
            <YAxis
              domain={[minY, maxY]}
              ticks={yTicks}
              stroke="#64748b"
              tick={{ fontSize: 13, fill: '#334155' }}
              tickFormatter={(t) => `${t}°C`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#ffffff',
                borderColor: '#93c5fd',
                borderRadius: '0.75rem',
                boxShadow: '0 10px 25px -5px rgba(30, 64, 175, 0.14)',
                fontSize: '13px',
                color: '#0f172a',
              }}
              labelFormatter={(m) => `Time in Carrier: ${m} min`}
              formatter={(val, name) => [`${val}°C`, name]}
            />
            <Legend wrapperStyle={{ fontSize: '13px', paddingTop: '10px', fontWeight: 500 }} />

            {/* Ideal WHO Cold-Chain Band (+2°C to +8°C) */}
            <ReferenceArea y1={2} y2={8} fill="#10b981" fillOpacity={0.14} />
            {/* Sub-Zero Freeze Zone */}
            <ReferenceArea y1={minY} y2={0} fill="#f43f5e" fillOpacity={0.11} />

            {/* Crimson Freeze-Damage Threshold */}
            {criticalFreezePoint !== null && (
              <ReferenceLine
                y={criticalFreezePoint}
                stroke="#dc2626"
                strokeWidth={2}
                strokeDasharray="4 4"
                label={{
                  value: `Freeze Damage Limit (${criticalFreezePoint}°C)`,
                  position: 'insideTopRight',
                  fill: '#b91c1c',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              />
            )}

            {/* Solid Emerald: Safe Plan */}
            <Line
              type="monotone"
              dataKey="safe_vial_c"
              name="Safe Plan (Recommended)"
              stroke="#059669"
              strokeWidth={3.5}
              dot={false}
              activeDot={{ r: 5 }}
            />
            {/* Dashed Dark Yellow: Your Plan (matches brand palette & stays visible on overlap) */}
            <Line
              type="monotone"
              dataKey="planned_vial_c"
              name="Your Plan (Vial Temp)"
              stroke="#ca8a04"
              strokeWidth={2.8}
              strokeDasharray="7 5"
              dot={false}
              activeDot={{ r: 5 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
