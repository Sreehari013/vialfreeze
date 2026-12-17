import { useState } from 'react';
import {
  Snowflake,
  ShieldCheck,
  AlertTriangle,
  MapPin,
  Clock,
  Play,
  Loader2,
  Layers,
  Thermometer,
  CheckCircle2,
  Droplets,
  Sparkles,
  FlaskConical,
} from 'lucide-react';
import { analyzeSession } from './api';
import ThermalChart from './components/ThermalChart';

const LIVE_PRESETS = [
  { key: 'leh', label: 'Leh, Ladakh', tag: 'Live' },
  { key: 'shimla', label: 'Shimla, HP', tag: 'Live' },
  { key: 'gorakhpur', label: 'Gorakhpur, UP', tag: 'Live' },
  { key: 'Dras', label: 'Drās, Ladakh', tag: 'Live' },
];

const SIMULATED_PRESET = {
  key: 'gorakhpur_summer_heatwave',
  label: 'Gorakhpur +38°C',
  tag: 'Simulated · Non-Live',
};

const UIP_VACCINES = [
  { name: 'HepB', note: 'Damaged at -0.5°C', type: 'critical' },
  { name: 'Pentavalent', note: 'Damaged at -0.5°C', type: 'critical' },
  { name: 'PCV', note: 'Damaged at -0.5°C', type: 'critical' },
  { name: 'IPV', note: 'Damaged at -3.0°C', type: 'moderate' },
  { name: 'DPT', note: 'Damaged at -3.0°C', type: 'moderate' },
  { name: 'TT', note: 'Damaged at -3.0°C', type: 'moderate' },
  { name: 'OPV', note: 'Freeze-Safe Shield', type: 'buffer' },
  { name: 'BCG', note: 'Freeze-Safe Shield', type: 'buffer' },
  { name: 'Measles', note: 'Freeze-Safe Shield', type: 'buffer' },
];

function formatDuration(decimalMinutes) {
  if (decimalMinutes === null || decimalMinutes === undefined) return '';
  const totalSeconds = Math.round(Number(decimalMinutes) * 60);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) return `${secs} sec`;
  if (secs === 0) return `${mins} min`;
  return `${mins} min ${secs} sec`;
}

export default function App() {
  const [location, setLocation] = useState('leh');
  const [freezerTemp, setFreezerTemp] = useState(-20);
  const [plannedWait, setPlannedWait] = useState(30);
  const [coolantMode, setCoolantMode] = useState('ice_pack');
  const [vaccines, setVaccines] = useState(['HepB', 'OPV']);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const toggleVaccine = (vaxName) => {
    setVaccines((prev) =>
      prev.includes(vaxName) ? prev.filter((v) => v !== vaxName) : [...prev, vaxName]
    );
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!location.trim()) {
      setError('Please pick a route button or type a city name.');
      return;
    }
    if (vaccines.length === 0) {
      setError('Please select at least one vaccine.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const data = await analyzeSession({
        location: location.trim(),
        freezer_temp_c: Number(freezerTemp),
        planned_wait_mins: Number(plannedWait),
        coolant_mode: coolantMode,
        vaccines,
      });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const analysis = result?.analysis;
  const weather = result?.weather;
  const hasBreach = Boolean(analysis && analysis.freeze_breach_minute !== null);
  const curvesMatch = Boolean(
    analysis &&
      Math.abs(analysis.min_vial_temp_planned_c - analysis.min_vial_temp_safe_c) < 0.05
  );
  const isSimulatedWeather = Boolean(weather && weather.source !== 'open_meteo_live');
  const formattedWait = analysis ? formatDuration(analysis.conditioning.required_wait_mins) : '';

  return (
    <div className="min-h-screen pb-16">
      {/* Royal Blue Medical-Grade Header */}
      <header className="bg-gradient-to-r from-blue-950 via-blue-800 to-sky-700 text-white shadow-md">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-7 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 shadow-inner">
              <Snowflake className="w-8 h-8 text-sky-100" />
            </div>
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">VialFreeze</h1>
              <p className="text-sm sm:text-base text-blue-100 mt-0.5">
                Vaccine Freeze-Protection &amp; Ice-Pack Safety Checker
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs sm:text-sm font-medium bg-white/15 backdrop-blur-sm px-4 py-2 rounded-full border border-white/25">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-pulse" />
            Live AWS Cloud · ap-southeast-2
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 sm:px-8 -mt-4 space-y-7">
        {/* Clean, Well-Spaced 3-Step Input Card */}
        <form
          onSubmit={handleAnalyze}
          className="bg-white/95 backdrop-blur border border-blue-100 rounded-2xl shadow-lg shadow-blue-900/5 p-6 sm:p-8 space-y-8"
        >
          {/* STEP 1: Route & City */}
          <section className="space-y-4">
            <div className="flex items-start gap-3.5">
              <span className="w-7 h-7 mt-0.5 rounded-full bg-gradient-to-br from-blue-700 to-sky-500 text-white text-sm font-bold flex items-center justify-center shadow-sm shrink-0">
                1
              </span>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Where are you delivering vaccines?
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Select a live city preset, run a simulated summer test, or type any city name.
                </p>
              </div>
            </div>

            <div className="pl-0 sm:pl-10 space-y-4">
              {/* Live Cities + Separated Simulated Test Case */}
              <div className="flex flex-wrap items-center gap-2.5">
                {LIVE_PRESETS.map((p) => {
                  const selected = location === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setLocation(p.key)}
                      className={`text-sm px-3.5 py-2 rounded-xl border font-medium transition flex items-center gap-2 cursor-pointer ${
                        selected
                          ? 'bg-gradient-to-r from-blue-700 to-sky-500 text-white border-blue-700 shadow-sm'
                          : 'bg-blue-50/70 border-blue-100 text-slate-800 hover:bg-blue-100/70'
                      }`}
                    >
                      <span>{p.label}</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          selected ? 'bg-white/20 text-white' : 'bg-white text-blue-700'
                        }`}
                      >
                        {p.tag}
                      </span>
                    </button>
                  );
                })}

                <span className="hidden sm:inline-block h-6 w-px bg-slate-200 mx-1" />

                {/* Clearly Badged Simulated (Non-Live) Stress Test */}
                <button
                  type="button"
                  onClick={() => setLocation(SIMULATED_PRESET.key)}
                  className={`text-sm px-3.5 py-2 rounded-xl border border-dashed font-medium transition flex items-center gap-2 cursor-pointer ${
                    location === SIMULATED_PRESET.key
                      ? 'bg-amber-600 text-white border-amber-700 shadow-sm'
                      : 'bg-amber-50/80 border-amber-300 text-amber-900 hover:bg-amber-100/80'
                  }`}
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>{SIMULATED_PRESET.label}</span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                      location === SIMULATED_PRESET.key
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-amber-800 border border-amber-200'
                    }`}
                  >
                    {SIMULATED_PRESET.tag}
                  </span>
                </button>
              </div>

              <div className="relative max-w-md">
                <MapPin className="w-4 h-4 text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Type any city (e.g., Leh, Shimla, Jaipur, Coimbatore)"
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-blue-200 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>
            </div>
          </section>

          {/* STEP 2: Packing Parameters & Vaccines */}
          <section className="pt-7 border-t border-slate-100 space-y-5">
            <div className="flex items-start gap-3.5">
              <span className="w-7 h-7 mt-0.5 rounded-full bg-gradient-to-br from-blue-700 to-sky-500 text-white text-sm font-bold flex items-center justify-center shadow-sm shrink-0">
                2
              </span>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  How are you packing the vaccine box?
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Adjust your freezer temperature, ice-pack warm-up time, cooling pack type, and vaccines.
                </p>
              </div>
            </div>

            <div className="pl-0 sm:pl-10 space-y-6">
              {/* 3 Symmetrical Parameter Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="bg-slate-50/85 border border-blue-100 rounded-xl p-4 flex flex-col justify-between">
                  <label className="flex items-center justify-between text-sm font-semibold text-slate-800 mb-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Thermometer className="w-4 h-4 text-blue-600" />
                      Freezer Temp
                    </span>
                    <span className="font-bold text-blue-800 bg-blue-100/80 px-2.5 py-0.5 rounded-md">
                      {freezerTemp}°C
                    </span>
                  </label>
                  <input
                    type="range"
                    min="-30"
                    max="-5"
                    step="1"
                    value={freezerTemp}
                    onChange={(e) => setFreezerTemp(Number(e.target.value))}
                    className="w-full accent-blue-700 cursor-pointer"
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-2">
                    <span>-30°C</span>
                    <span>Default -20°C</span>
                    <span>-5°C</span>
                  </div>
                </div>

                <div className="bg-slate-50/85 border border-blue-100 rounded-xl p-4 flex flex-col justify-between">
                  <label className="flex items-center justify-between text-sm font-semibold text-slate-800 mb-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-blue-600" />
                      Warm-Up Time
                    </span>
                    <span className="font-bold text-blue-800 bg-blue-100/80 px-2.5 py-0.5 rounded-md">
                      {plannedWait} min
                    </span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="240"
                    step="5"
                    value={plannedWait}
                    onChange={(e) => setPlannedWait(Number(e.target.value))}
                    className="w-full accent-blue-700 cursor-pointer"
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-2">
                    <span>0 min (Direct)</span>
                    <span>240 min</span>
                  </div>
                </div>

                <div className="bg-slate-50/85 border border-blue-100 rounded-xl p-4 flex flex-col justify-between">
                  <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 mb-3">
                    <Droplets className="w-4 h-4 text-blue-600" />
                    Cooling Pack Used
                  </label>
                  <select
                    value={coolantMode}
                    onChange={(e) => setCoolantMode(e.target.value)}
                    className="w-full rounded-lg bg-white border border-blue-200 px-3 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  >
                    <option value="ice_pack">Frozen Ice Pack (from freezer)</option>
                    <option value="cool_water_pack">Cool Water Pack (+4°C liquid)</option>
                  </select>
                </div>
              </div>

              {/* Vaccine Selector */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">
                    Vaccines Being Carried ({vaccines.length} selected)
                  </span>
                  <span className="text-xs font-medium text-blue-800 bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                    Tip: Adding OPV, BCG, or Measles shields sensitive vials from cold
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {UIP_VACCINES.map((vax) => {
                    const active = vaccines.includes(vax.name);
                    const badgeStyle =
                      vax.type === 'critical'
                        ? 'text-rose-700 bg-rose-50'
                        : vax.type === 'moderate'
                        ? 'text-amber-800 bg-amber-50'
                        : 'text-sky-700 bg-sky-50';

                    return (
                      <button
                        key={vax.name}
                        type="button"
                        onClick={() => toggleVaccine(vax.name)}
                        className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                            : 'bg-white border-slate-200 hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">{vax.name}</span>
                          {active && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                        </div>
                        <span
                          className={`inline-block mt-2 text-xs font-medium px-2 py-0.5 rounded ${badgeStyle}`}
                        >
                          {vax.note}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* STEP 3: Primary Action */}
          <section className="pt-7 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-700 to-sky-500 text-white text-sm font-bold flex items-center justify-center shadow-sm shrink-0">
                3
              </span>
              <p className="text-sm sm:text-base text-slate-700">
                Run a 6-hour safety check before sealing the vaccine carrier.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-sky-500 hover:from-blue-800 hover:to-sky-600 text-white font-semibold text-base shadow-md shadow-blue-700/25 transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />}
              {loading ? 'Checking Vaccine Safety...' : 'Run Thermal Safety Check'}
            </button>
          </section>

          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm sm:text-base flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}
        </form>

        {/* Empty State */}
        {!analysis && !loading && (
          <div className="bg-white/90 border border-dashed border-blue-200 rounded-2xl p-9 text-center space-y-2">
            <Sparkles className="w-9 h-9 text-blue-600 mx-auto" />
            <h3 className="text-lg font-bold text-slate-800">
              Ready to Check Your Vaccine Box
            </h3>
            <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto">
              Pick a city above and click <strong>Run Thermal Safety Check</strong> to see live
              weather, exact warm-up time, and a 6-hour vaccine safety forecast.
            </p>
          </div>
        )}

        {/* Results Dashboard */}
        {analysis && weather && (
          <div className="space-y-6">
            {/* Clean Non-Repetitive Verdict Banner + Highlighted Recommended Action */}
            <div
              className={`rounded-2xl p-6 border shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5 ${
                hasBreach
                  ? 'bg-gradient-to-r from-rose-50 via-rose-50/75 to-blue-50/50 border-rose-200'
                  : 'bg-gradient-to-r from-emerald-50 via-emerald-50/75 to-sky-50/60 border-emerald-200'
              }`}
            >
              <div className="flex items-start gap-3.5 max-w-xl">
                {hasBreach ? (
                  <AlertTriangle className="w-7 h-7 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <ShieldCheck className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-bold uppercase tracking-wide px-3 py-0.5 rounded-full ${
                        hasBreach ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {hasBreach ? 'Action Required' : 'Safe to Pack'}
                    </span>
                    <h3
                      className={`text-base sm:text-lg font-bold ${
                        hasBreach ? 'text-rose-950' : 'text-emerald-950'
                      }`}
                    >
                      {hasBreach
                        ? `Vaccines will freeze in ${analysis.freeze_breach_minute} minutes under your plan`
                        : 'Your vaccines stay safely above the freeze limit'}
                    </h3>
                  </div>

                  {/* Concise clinical reason — no duplicate warm-up time */}
                  <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                    {analysis.conditioning.subzero_ambient ? (
                      <>
                        Outside air in <strong>{weather.location}</strong> is below freezing (
                        <strong>{weather.ambient_temp_c}°C</strong>), so ice packs cannot warm up to
                        0°C outdoors.
                      </>
                    ) : hasBreach ? (
                      <>
                        Your current warm-up leaves ice packs at{' '}
                        <strong>{analysis.planned_protocol.initial_pack_c}°C</strong>, chilling
                        sensitive vials past their freeze-damage limit.
                      </>
                    ) : (
                      <>
                        Confirm liquid water droplets have formed inside the ice packs before
                        sealing the vaccine carrier.
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Prominent Royal-Blue Recommended Action Card */}
              <div className="bg-gradient-to-br from-blue-800 via-blue-700 to-sky-600 text-white rounded-2xl px-6 py-4 shadow-md shadow-blue-900/20 ring-4 ring-blue-200/70 shrink-0 lg:min-w-[270px]">
                <p className="text-xs font-semibold uppercase tracking-wider text-sky-100">
                  Recommended Action
                </p>
                <p className="text-lg sm:text-xl font-bold mt-1 leading-snug">
                  {analysis.conditioning.subzero_ambient
                    ? 'Switch to Cool Water Packs (+4°C)'
                    : `Warm ice packs for ${formattedWait}`}
                </p>
              </div>
            </div>

            {/* 4 Clear Status-Tinted KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 1. Outside Weather */}
              <div
                className={`rounded-2xl p-5 shadow-sm border ${
                  isSimulatedWeather
                    ? 'bg-amber-50/70 border-amber-200'
                    : 'bg-blue-50/60 border-blue-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-blue-950">Outside Weather</p>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      isSimulatedWeather
                        ? 'bg-amber-600 text-white'
                        : 'bg-blue-700 text-white'
                    }`}
                  >
                    {isSimulatedWeather ? 'TEST' : 'LIVE'}
                  </span>
                </div>
                <p className="text-3xl font-bold text-blue-900 mt-2">
                  {weather.ambient_temp_c}°C
                </p>
                <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-snug break-words">
                  {weather.location}
                </p>
                {isSimulatedWeather && (
                  <p className="text-xs font-medium text-amber-800 mt-1">
                    Simulated test case (non-live)
                  </p>
                )}
              </div>

              {/* 2. Your Plan */}
              <div
                className={`rounded-2xl p-5 shadow-sm border ${
                  hasBreach
                    ? 'bg-rose-50/75 border-rose-200'
                    : 'bg-emerald-50/75 border-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">Your Plan</p>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                      hasBreach ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {hasBreach ? 'UNSAFE' : 'SAFE'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Coldest vaccine vial temp</p>
                <p
                  className={`text-3xl font-bold mt-1 ${
                    hasBreach ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {analysis.min_vial_temp_planned_c}°C
                </p>
                <p
                  className={`text-xs sm:text-sm font-medium mt-1.5 ${
                    hasBreach ? 'text-rose-800' : 'text-emerald-800'
                  }`}
                >
                  {hasBreach
                    ? `Freezes at ${analysis.freeze_breach_minute} min`
                    : curvesMatch
                    ? 'Matches Safe Plan'
                    : 'Stays above freeze limit'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Pack at packing: {analysis.planned_protocol.initial_pack_c}°C
                </p>
              </div>

              {/* 3. Safe Plan */}
              <div className="bg-emerald-50/75 border border-emerald-200 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">Safe Plan</p>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                    SAFE
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Coldest vaccine vial temp</p>
                <p className="text-3xl font-bold text-emerald-700 mt-1">
                  {analysis.min_vial_temp_safe_c}°C
                </p>
                <p className="text-xs sm:text-sm text-emerald-800 font-medium mt-1.5">
                  {analysis.safe_protocol.coolant_mode === 'cool_water_pack'
                    ? 'Cool Water Pack (+4°C)'
                    : `Warm-up: ${formattedWait}`}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Pack at packing: {analysis.safe_protocol.initial_pack_c}°C
                </p>
              </div>

              {/* 4. How to Pack the Box */}
              <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-5 shadow-sm">
                <p className="text-sm font-semibold text-sky-950 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-700" />
                  How to Pack Box
                </p>
                <div className="mt-3 space-y-2.5">
                  <div>
                    <p className="text-xs text-slate-500">Outer Shield (near packs)</p>
                    <p className="text-sm text-sky-800 font-bold">
                      {analysis.packing_layout.outer_buffer.join(', ') || 'None'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Protected Center</p>
                    <p className="text-sm text-blue-950 font-bold">
                      {analysis.packing_layout.inner_protected.join(', ') || 'None'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive 6-Hour Forecast Graph */}
            <ThermalChart
              sampledPoints={analysis.sampled_points}
              criticalFreezePoint={analysis.critical_freeze_point_c}
              curvesMatch={curvesMatch}
            />
          </div>
        )}
      </main>
    </div>
  );
}
