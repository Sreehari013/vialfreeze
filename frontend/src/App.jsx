import { useEffect, useRef, useState } from 'react';
import {
  Snowflake,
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
  ExternalLink,
} from 'lucide-react';
import { analyzeSession, dispatchSession, fetchSessions, sendPhcAlert } from './api';
import ThermalChart from './components/ThermalChart';
import CarrierDiagram from './components/CarrierDiagram';
import PresetBar from './components/PresetBar';
import SafetyGateCard from './components/SafetyGateCard';
import AgentGuardrailPanel from './components/AgentGuardrailPanel';
import DispatchAuditPanel from './components/DispatchAuditPanel';
import IntroSplash from './components/IntroSplash';

const LIVE_PRESETS = [
  { key: 'leh', label: 'Leh, Ladakh', tag: 'Live' },
  { key: 'shimla', label: 'Shimla, HP', tag: 'Live' },
  { key: 'gorakhpur', label: 'Gorakhpur, UP', tag: 'Live' },
  { key: 'Dras', label: 'Drās, Ladakh', tag: 'Live' },
];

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
  const [overrideTempC, setOverrideTempC] = useState(null);
  const [activePresetId, setActivePresetId] = useState(null);
  const [freezerTemp, setFreezerTemp] = useState(-20);
  const [plannedWait, setPlannedWait] = useState(30);
  const [coolantMode, setCoolantMode] = useState('ice_pack');
  const [vaccines, setVaccines] = useState(['HepB', 'OPV']);
  const [voiceLanguage, setVoiceLanguage] = useState('en-IN');

  const [loading, setLoading] = useState(false);
  const [testingHack, setTestingHack] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [dispatchFeedback, setDispatchFeedback] = useState(null);
  const [alertFeedback, setAlertFeedback] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [introPhase, setIntroPhase] = useState('center');
  const headerRef = useRef(null);
  const logoIconRef = useRef(null);
  const logoTitleRef = useRef(null);
  const showRealLogo = introPhase === 'fade' || introPhase === 'done';
  const showPageContent = introPhase !== 'center';

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const data = await fetchSessions(10);
      setSessions(data.sessions || []);
    } catch {
      // Non-blocking: audit table stays empty if backend isn't reachable yet
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const toggleVaccine = (vaxName) => {
    setActivePresetId(null);
    setVaccines((prev) =>
      prev.includes(vaxName) ? prev.filter((v) => v !== vaxName) : [...prev, vaxName]
    );
  };

  const runAnalysis = async (customParams = null, { isHackTest = false } = {}) => {
    const reqLocation = (customParams?.location ?? location).trim();
    const reqVaccines = customParams?.vaccines ?? vaccines;
    const reqFreezer = Number(customParams?.freezer_temp_c ?? freezerTemp);
    const reqWait = Number(customParams?.planned_wait_mins ?? plannedWait);
    const reqCoolant = customParams?.coolant_mode ?? coolantMode;
    const reqOverride =
      customParams && 'override_temp_c' in customParams
        ? customParams.override_temp_c
        : overrideTempC;
    const reqLang = customParams?.language ?? voiceLanguage;
    if (!reqLocation) {
      setError('Please pick a route button or type a city name.');
      return;
    }
    if (!reqVaccines || reqVaccines.length === 0) {
      setError('Please select at least one vaccine.');
      return;
    }

    setError('');
    setDispatchFeedback(null);
    setAlertFeedback(null);
    if (isHackTest) setTestingHack(true);
    else setLoading(true);

    try {
      const payload = {
        location: reqLocation,
        freezer_temp_c: reqFreezer,
        planned_wait_mins: reqWait,
        coolant_mode: reqCoolant,
        vaccines: reqVaccines,
        language: reqLang,
      };
      if (reqOverride !== null && reqOverride !== undefined) {
        payload.override_temp_c = Number(reqOverride);
      }
      if (customParams?.simulated_hack) {
        payload.simulated_hack = customParams.simulated_hack;
      }

      const data = await analyzeSession(payload);
      setResult(data);
      if (data?.alerts?.sent) {
        setAlertFeedback(data.alerts);
      }
      loadSessions();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setTestingHack(false);
    }
  };

  const handleAnalyze = (e) => {
    e.preventDefault();
    runAnalysis();
  };

  const handleSelectPreset = (preset) => {
    const p = preset.params;
    setActivePresetId(preset.id);
    setLocation(p.location);
    setOverrideTempC(p.override_temp_c ?? null);
    setFreezerTemp(p.freezer_temp_c);
    setPlannedWait(p.planned_wait_mins);
    setCoolantMode(p.coolant_mode);
    setVaccines(p.vaccines);
    runAnalysis(p);
  };

  const handleApplySafeCounterfactual = () => {
    if (!result?.analysis) return;
    const cond = result.analysis.conditioning || {};
    const needsCoolWater =
      cond.subzero_ambient ||
      cond.recommended_coolant === 'cool_water_pack' ||
      (result.weather?.ambient_temp_c !== undefined && Number(result.weather.ambient_temp_c) <= 0.5);

    if (needsCoolWater) {
      setCoolantMode('cool_water_pack');
      setPlannedWait(0);
      runAnalysis({ coolant_mode: 'cool_water_pack', planned_wait_mins: 0 });
    } else {
      const safeWait = Math.min(240, Math.ceil(Number(cond.required_wait_mins || 60)));
      setPlannedWait(safeWait);
      setCoolantMode('ice_pack');
      runAnalysis({ planned_wait_mins: safeWait, coolant_mode: 'ice_pack' });
    }
  };

  const handleTestSaltHack = () => {
    runAnalysis(
      {
        simulated_hack:
          'Pro tip: add salt water or brine to the ice packs to keep them colder longer.',
      },
      { isHackTest: true }
    );
  };

  const handleChangeVoiceLanguage = (nextLang) => {
    setVoiceLanguage(nextLang);
    if (result) {
      runAnalysis({ language: nextLang });
    }
  };

  const handleConfirmDispatch = async () => {
    if (!result?.session_id) return;
    setDispatching(true);
    setDispatchFeedback(null);
    try {
      const res = await dispatchSession({ session_id: result.session_id });
      setDispatchFeedback({
        statusCode: res.statusCode,
        message:
          res.message ||
          (res.statusCode === 200
            ? `Session ${result.session_id} atomically locked as DISPATCHED in DynamoDB.`
            : 'Dispatch rejected by DynamoDB conditional lock.'),
      });
      if (res.statusCode === 200) {
        setResult((prev) => (prev ? { ...prev, dispatch_status: 'DISPATCHED' } : prev));
      }
      loadSessions();
    } catch (err) {
      setDispatchFeedback({ statusCode: 500, message: err.message });
    } finally {
      setDispatching(false);
    }
  };

  const handleSendAlert = async () => {
    if (!result) return;
    setSendingAlert(true);
    try {
      const res = await sendPhcAlert({
        session_id: result.session_id,
        location: result.weather?.location,
        ambient_temp_c: result.weather?.ambient_temp_c,
        vaccines,
        min_vial_temp_planned_c: result.analysis?.min_vial_temp_planned_c,
        risk_status: result.risk_status,
        hook_triggered: result.safety_hook?.hook_triggered,
      });
      setAlertFeedback(res.alert || res);
    } catch (err) {
      setAlertFeedback({ sent: false, status: 'error', error: err.message });
    } finally {
      setSendingAlert(false);
    }
  };

  const analysis = result?.analysis;
  const weather = result?.weather;
  const hasBreach = Boolean(
    result?.risk_status === 'RED' || (analysis && analysis.freeze_breach_minute !== null)
  );
  const maxPlannedC = analysis?.max_vial_temp_planned_c ?? null;
  const hasHeatBreach = Boolean(maxPlannedC !== null && Number(maxPlannedC) > 8.0);
  const isUnsafePlan = Boolean(hasBreach || hasHeatBreach);
  const effectiveRisk = result?.risk_status || (hasBreach ? 'RED' : 'GREEN');
  const curvesMatch = Boolean(
    analysis &&
      Math.abs(analysis.min_vial_temp_planned_c - analysis.min_vial_temp_safe_c) < 0.05
  );
  const isSimulatedWeather = Boolean(weather && weather.source !== 'open_meteo_live');
  const formattedWait = analysis ? formatDuration(analysis.conditioning.required_wait_mins) : '';

  return (
    <div className={introPhase === 'done' ? 'min-h-screen flex flex-col' : 'h-screen overflow-hidden flex flex-col'}>
      <IntroSplash
        headerRef={headerRef}
        logoIconRef={logoIconRef}
        logoTitleRef={logoTitleRef}
        onPhaseChange={setIntroPhase}
      />
      {/* Royal Blue Medical-Grade Header */}
      <header ref={headerRef} className="bg-gradient-to-r from-blue-950 via-blue-800 to-sky-700 text-white shadow-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-7 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              ref={logoIconRef}
              className={`p-3 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 shadow-inner transition-opacity duration-150 ${
                showRealLogo ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <Snowflake className="w-8 h-8 text-sky-100" />
            </div>
            <div>
              <h1
                ref={logoTitleRef}
                className={`inline-block text-3xl sm:text-4xl font-bold tracking-tight transition-opacity duration-150 ${
                  showRealLogo ? 'opacity-100' : 'opacity-0'
                }`}
              >
                VialFreeze
              </h1>
              <p
                className={`text-sm sm:text-base text-blue-100 mt-0.5 transition-all duration-700 delay-200 ${
                  showPageContent ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
                }`}
              >
                Clinical Cold-Chain Mission Control &amp; Vaccine Freeze-Protection
              </p>
            </div>
          </div>

          <div
            className={`flex items-center gap-2 text-xs sm:text-sm font-medium bg-white/15 backdrop-blur-sm px-4 py-2 rounded-full border border-white/25 transition-all duration-700 delay-200 ${
              showPageContent ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-pulse" />
            AWS Serverless · ap-southeast-2
          </div>
        </div>
      </header>

      <main
        className="relative z-40 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 -mt-4 pb-12 space-y-6 will-change-transform"
        style={{
          transform: showPageContent
            ? 'translate3d(0, 0, 0)'
            : 'translate3d(0, calc(100vh - 115px), 0)',
          opacity: showPageContent ? 1 : 0,
          transition: showPageContent
            ? 'transform 1350ms cubic-bezier(0.16, 1, 0.3, 1), opacity 350ms ease'
            : 'none',
        }}
      >
        {/* One-Click India Winter Crisis Presets */}
        <div>
          <PresetBar
            activePresetId={activePresetId}
            onSelectPreset={handleSelectPreset}
            loading={loading}
          />
        </div>

        {/* Clean, Well-Spaced 3-Step Input Card */}
        <form
          onSubmit={handleAnalyze}
          className="bg-white/95 backdrop-blur border border-blue-100 rounded-2xl shadow-lg shadow-blue-900/5 p-5 sm:p-8 space-y-7"
          style={{
            transition: 'transform 1350ms cubic-bezier(0.16, 1, 0.3, 1) 200ms, opacity 1150ms ease 200ms',
            transform: showPageContent ? 'translate3d(0, 0, 0)' : 'translate3d(0, 110px, 0)',
            opacity: showPageContent ? 1 : 0,
          }}
        >
          {/* STEP 1: Route & City */}
          <section className="space-y-4">
            <div className="flex items-start gap-3.5">
              <span className="w-7 h-7 mt-0.5 rounded-full bg-gradient-to-br from-blue-700 to-sky-500 text-white text-sm font-bold flex items-center justify-center shadow-sm shrink-0">
                1
              </span>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Where are you packing &amp; conditioning the vaccine box?
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Select a live city preset or type any clinic location (city) name.
                </p>
              </div>
            </div>

            <div className="pl-0 sm:pl-10 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                {LIVE_PRESETS.map((p) => {
                  const selected = location === p.key && overrideTempC === null;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => {
                        setActivePresetId(null);
                        setOverrideTempC(null);
                        setLocation(p.key);
                      }}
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
              </div>

              <div className="relative max-w-md">
                <MapPin className="w-4 h-4 text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => {
                    setActivePresetId(null);
                    setOverrideTempC(null);
                    setLocation(e.target.value);
                  }}
                  placeholder="Type any city (e.g., Leh, Shimla, Jaipur, Coimbatore)"
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-blue-200 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>
            </div>
          </section>

          {/* STEP 2: Packing Parameters & Vaccines */}
          <section className="pt-6 border-t border-slate-100 space-y-5">
            <div className="flex items-start gap-3.5">
              <span className="w-7 h-7 mt-0.5 rounded-full bg-gradient-to-br from-blue-700 to-sky-500 text-white text-sm font-bold flex items-center justify-center shadow-sm shrink-0">
                2
              </span>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  How are you packing the vaccine box?
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Adjust freezer temperature, ice-pack warm-up time, cooling pack type, and vaccines.
                </p>
              </div>
            </div>

            <div className="pl-0 sm:pl-10 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* 1. Cooling Pack Used (First) */}
                <div className="bg-slate-50/85 border border-blue-100 rounded-xl p-4 flex flex-col justify-between">
                  <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 mb-3">
                    <Droplets className="w-4 h-4 text-blue-600" />
                    Cooling Pack Used
                  </label>
                  <select
                    value={coolantMode}
                    onChange={(e) => {
                      const nextMode = e.target.value;
                      setCoolantMode(nextMode);
                      if (nextMode === 'cool_water_pack') {
                        setPlannedWait(0);
                      }
                    }}
                    className="w-full rounded-lg bg-white border border-blue-200 px-3 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  >
                    <option value="ice_pack">Frozen Ice Pack (from freezer)</option>
                    <option value="cool_water_pack">Cool Water Pack (+4°C liquid)</option>
                  </select>
                </div>

                {/* 2. Freezer Temp (Disabled & greyed out when Cool Water Pack is selected) */}
                <div
                  className={`border rounded-xl p-4 flex flex-col justify-between transition ${
                    coolantMode === 'cool_water_pack'
                      ? 'bg-slate-100 border-slate-200 opacity-50 pointer-events-none select-none'
                      : 'bg-slate-50/85 border-blue-100'
                  }`}
                >
                  <label className="flex items-center justify-between text-sm font-semibold text-slate-800 mb-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Thermometer className="w-4 h-4 text-blue-600" />
                      Freezer Temp
                    </span>
                    <span className="font-bold text-blue-800 bg-blue-100/80 px-2.5 py-0.5 rounded-md">
                      {coolantMode === 'cool_water_pack' ? 'N/A' : `${freezerTemp}°C`}
                    </span>
                  </label>
                  <input
                    type="range"
                    min="-30"
                    max="-5"
                    step="1"
                    disabled={coolantMode === 'cool_water_pack'}
                    value={freezerTemp}
                    onChange={(e) => setFreezerTemp(Number(e.target.value))}
                    className="w-full accent-blue-700 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-2">
                    <span>-30°C</span>
                    <span>Default -20°C</span>
                    <span>-5°C</span>
                  </div>
                </div>

                {/* 3. Planned Wait Time (Slider disabled/greyed & badge shows 'Direct Packing' for Water Pack) */}
                <div className="bg-slate-50/85 border border-blue-100 rounded-xl p-4 flex flex-col justify-between">
                  <label className="flex items-center justify-between text-sm font-semibold text-slate-800 mb-3 gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-blue-600" />
                      Planned Wait Time
                    </span>
                    <span className="font-bold text-blue-800 bg-blue-100/80 px-2.5 py-0.5 rounded-md text-xs sm:text-sm">
                      {coolantMode === 'cool_water_pack' ? 'Direct Packing' : `${plannedWait} min`}
                    </span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="240"
                    step="5"
                    disabled={coolantMode === 'cool_water_pack'}
                    value={coolantMode === 'cool_water_pack' ? 0 : plannedWait}
                    onChange={(e) => setPlannedWait(Number(e.target.value))}
                    className={`w-full ${
                      coolantMode === 'cool_water_pack'
                        ? 'opacity-40 accent-slate-400 cursor-not-allowed'
                        : 'accent-blue-700 cursor-pointer'
                    }`}
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-2">
                    <span>0 min (Direct)</span>
                    <span>240 min</span>
                  </div>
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
          <section className="pt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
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
          <div className="bg-white/90 border border-dashed border-blue-200 rounded-2xl p-9 text-center space-y-2"
            style={{
              transition: 'transform 1400ms cubic-bezier(0.16, 1, 0.3, 1) 320ms, opacity 1200ms ease 320ms',
              transform: showPageContent ? 'translate3d(0, 0, 0)' : 'translate3d(0, 120px, 0)',
              opacity: showPageContent ? 1 : 0,
            }}
          >
            <Sparkles className="w-9 h-9 text-blue-600 mx-auto" />
            <h3 className="text-lg font-bold text-slate-800">Ready to Check Your Vaccine Box</h3>
            <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto">
              Click any India winter crisis preset above or click{' '}
              <strong>Run Thermal Safety Check</strong> to inspect live weather, the 1.7 L carrier
              packing map, 6-hour thermal curves, and DynamoDB safety locks.
            </p>
          </div>
        )}

        {/* Mission Control Results Dashboard */}
        {analysis && weather && (
          <div className="space-y-6">
            {/* 1. Safety Gate Banner + One-Click Counterfactual Button */}
            <SafetyGateCard
              riskStatus={effectiveRisk}
              ambientTempC={weather.ambient_temp_c}
              requiredWaitMins={analysis.conditioning.required_wait_mins}
              recommendedCoolant={
                result?.safety_hook?.recommended_coolant ||
                analysis.conditioning.recommended_coolant ||
                analysis.safe_protocol.coolant_mode
              }
              coolantMode={coolantMode}
              location={weather.location}
              hasHeatBreach={hasHeatBreach}
              maxVialTempC={maxPlannedC}
              onApplySafeCounterfactual={handleApplySafeCounterfactual}
              loading={loading}
            />
            {/* 2. 4 Status-Tinted KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Outside Weather */}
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
                      isSimulatedWeather ? 'bg-amber-600 text-white' : 'bg-blue-700 text-white'
                    }`}
                  >
                    {isSimulatedWeather ? 'TEST' : 'LIVE'}
                  </span>
                </div>
                <p className="text-3xl font-bold text-blue-900 mt-2">{weather.ambient_temp_c}°C</p>
                <p className="text-sm font-medium text-slate-600 mt-1.5 leading-snug break-words">
                  {weather.location}
                </p>
                {isSimulatedWeather && (
                  <p className="text-xs font-medium text-amber-800 mt-1">
                    Simulated test case (non-live)
                  </p>
                )}
              </div>

              {/* Your Plan */}
              <div
                className={`rounded-2xl p-5 shadow-sm border ${
                  isUnsafePlan
                    ? 'bg-rose-50/75 border-rose-200'
                    : 'bg-emerald-50/75 border-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">Your Plan</p>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                      isUnsafePlan ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {hasHeatBreach ? 'HEAT RISK' : hasBreach ? 'UNSAFE' : 'SAFE'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Coldest vaccine vial temp</p>
                <p
                  className={`text-3xl font-bold mt-1 ${
                    isUnsafePlan ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {analysis.min_vial_temp_planned_c}°C
                </p>
                <p
                  className={`text-xs sm:text-sm font-medium mt-1.5 ${
                    isUnsafePlan ? 'text-rose-800' : 'text-emerald-800'
                  }`}
                >
                  {analysis.freeze_breach_minute !== null
                    ? `Freezes at ${analysis.freeze_breach_minute} min`
                    : hasHeatBreach
                    ? `Overheats to ${Number(maxPlannedC).toFixed(1)}°C (> +8°C)`
                    : hasBreach
                    ? 'Blocked by safety buffer'
                    : curvesMatch
                    ? 'Matches Safe Plan'
                    : 'Stays within safe band'}
                </p>
                <p className="text-xs sm:text-sm font-semibold text-slate-800 mt-1.5">
                  Pack temp at packing: {analysis.planned_protocol.initial_pack_c}°C
                </p>
              </div>

              {/* Safe Plan */}
              <div className="bg-emerald-50/75 border border-emerald-200 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">Safe Plan</p>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                    RECOMMENDED
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Coldest vaccine vial temp</p>
                <p className="text-3xl font-bold text-emerald-700 mt-1">
                  {analysis.min_vial_temp_safe_c}°C
                </p>
                <p className="text-xs sm:text-sm text-emerald-800 font-medium mt-1.5">
                  {analysis.safe_protocol.coolant_mode === 'cool_water_pack'
                    ? 'Cool Water Pack (+4°C)'
                    : `Warm-up Ice Pack : ${formattedWait}`}
                </p>
                <p className="text-xs sm:text-sm font-semibold text-slate-800 mt-1.5">
                  Pack temp at packing: {analysis.safe_protocol.initial_pack_c}°C
                </p>
              </div>

              {/* How to Pack Box */}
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

            {/* 3. Full-Width 6-Hour Thermal Curve */}
            <ThermalChart
              sampledPoints={analysis.sampled_points}
              criticalFreezePoint={analysis.critical_freeze_point_c}
              curvesMatch={curvesMatch}
            />

            {/* 4. Full-Width 1.7 L Vaccine Carrier Diagram */}
            <CarrierDiagram
              vaccines={vaccines}
              coolantMode={coolantMode}
              packStartTempC={analysis.planned_protocol.initial_pack_c}
              minVialTempC={analysis.min_vial_temp_planned_c}
              riskStatus={effectiveRisk}
              ambientTempC={weather.ambient_temp_c}
              hasHeatBreach={hasHeatBreach}
            />

            {/* 5. Strands Clinical Directive + Polly Voice + Safety Hook Inspector */}
            <AgentGuardrailPanel
              agent={result.agent}
              safetyHook={result.safety_hook}
              voiceCue={result.voice_cue}
              voiceLanguage={voiceLanguage}
              onChangeVoiceLanguage={handleChangeVoiceLanguage}
              onTestSaltHack={handleTestSaltHack}
              testingHack={testingHack}
              loading={loading}
            />

            {/* 6. DynamoDB Dispatch Gate & Recent Sessions Audit Log */}
            <DispatchAuditPanel
              sessionId={result.session_id}
              riskStatus={effectiveRisk}
              dispatchStatus={result.dispatch_status}
              dispatchFeedback={dispatchFeedback}
              alertFeedback={alertFeedback}
              sessions={sessions}
              onConfirmDispatch={handleConfirmDispatch}
              onSendAlert={handleSendAlert}
              onRefreshSessions={loadSessions}
              dispatching={dispatching}
              sendingAlert={sendingAlert}
              loadingSessions={loadingSessions}
            />
          </div>
        )}
      </main>

      {/* Clinical Standards Footer */}
      <footer className="bg-white/80 border-t border-slate-200 py-5 px-4 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-slate-600">
          <p className="text-center sm:text-left">
            Grounded in <strong>WHO / India UIP</strong> cold-chain standards (+2°C to +8°C) • Live
            weather via <strong>Open-Meteo</strong>
          </p>
          <a
            href="https://github.com/Sreehari013/VialFreeze"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:text-blue-900"
          >
            GitHub: Sreehari013/VialFreeze
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </footer>
    </div>
  );
}
