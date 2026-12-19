import React from "react";
import {
  Bot,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  Flame,
  RefreshCw,
} from "lucide-react";

function renderDirectiveLines(text) {
  if (!text) return [];
  return String(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const cleaned = line.replace(/^[-•]\s*/, "");
      const match = cleaned.match(/^\*\*(.+?)\*\*\s*(.*)$/);
      if (match) {
        return { label: match[1].replace(/:$/, ""), body: match[2] };
      }
      return { label: null, body: cleaned.replace(/\*\*/g, "") };
    });
}

export default function AgentGuardrailPanel({
  agent = null,
  safetyHook = null,
  voiceCue = null,
  onTestSaltHack,
  testingHack = false,
  loading = false,
  voiceLanguage = "en-IN",
  onChangeVoiceLanguage,
}) {
  const lines = renderDirectiveLines(
    safetyHook?.sanitized_text || agent?.advisory_text || ""
  );
  const trace = agent?.agent_trace || [];
  const auditLog = safetyHook?.audit_log || [];
  const isBedrock = agent?.agent_mode === "strands-bedrock";

  const playBrowserPreview = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const text = agent?.advisory_short || "";
    if (!text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const targetLang = voiceCue?.language || voiceLanguage || "en-IN";
    utter.lang = targetLang;
    const voices = window.speechSynthesis.getVoices();
    const match =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2).toLowerCase()));
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* LEFT: AWS Strands Clinical Directive + @tool Trace + Polly Voice */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-blue-700" />
              <h3 className="text-lg font-bold text-slate-900">
                Clinical Packing Directive
              </h3>
            </div>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                isBedrock
                  ? "bg-blue-50 text-blue-700 border-blue-200"
                  : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {isBedrock ? "AWS Strands (Bedrock)" : "Deterministic Fallback"}
            </span>
          </div>

          {/* 3-Bullet Directive */}
          {lines.length > 0 ? (
            <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
              {lines.map((item, idx) => (
                <li
                  key={idx}
                  className={`rounded-xl p-3 border ${
                    item.body.includes("WHO/UIP Clinical Safety Override") ||
                    item.body.includes("Clinical Safety Override")
                      ? "bg-red-50 border-red-200 text-red-900"
                      : "bg-slate-50 border-slate-200/80"
                  }`}
                >
                  {item.label && (
                    <span className="font-bold text-slate-900 mr-1.5">
                      {item.label}:
                    </span>
                  )}
                  <span>{item.body}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">
              Run a thermal safety check to generate the 3-bullet PHC morning directive.
            </p>
          )}

          {/* @tool Execution Trace */}
          {trace.length > 0 && (
            <div className="pt-1">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Strands @tool Execution Trace
              </p>
              <div className="space-y-1.5">
                {trace.map((step, i) => (
                  <div
                    key={`${step.tool}-${i}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-emerald-50/60 border border-emerald-200/80 rounded-lg px-3 py-2"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <code className="font-mono">{step.tool}</code>
                    </span>
                    <span className="text-emerald-800 font-medium">
                      {step.duration_ms} ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Amazon Polly Voice Readiness Cue */}
        <div className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-blue-950">
              <Volume2 className="w-4 h-4 text-blue-700" />
              Amazon Polly Voice Cue (Aditi • {voiceCue?.language || voiceLanguage})
            </span>

            <div className="flex items-center gap-2">
              {onChangeVoiceLanguage && (
                <div className="inline-flex rounded-lg border border-blue-200 bg-white p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onChangeVoiceLanguage("en-IN")}
                    className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                      voiceLanguage === "en-IN"
                        ? "bg-blue-700 text-white"
                        : "text-blue-800 hover:bg-blue-50"
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onChangeVoiceLanguage("hi-IN")}
                    className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                      voiceLanguage === "hi-IN"
                        ? "bg-blue-700 text-white"
                        : "text-blue-800 hover:bg-blue-50"
                    }`}
                  >
                    हिंदी
                  </button>
                </div>
              )}

              <span className="text-[11px] font-semibold text-blue-700 bg-white px-2 py-0.5 rounded-full border border-blue-200">
                {voiceCue?.generated ? "Live Polly MP3" : "Local Preview Ready"}
              </span>
            </div>
          </div>

          {voiceCue?.generated && voiceCue?.audio_data_uri ? (
            <audio
              controls
              src={voiceCue.audio_data_uri}
              className="w-full h-10"
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                {agent?.advisory_short || "Voice cue generates automatically on each check."}
              </p>
              {agent?.advisory_short && (
                <button
                  type="button"
                  onClick={playBrowserPreview}
                  className="text-xs font-bold text-blue-700 bg-white hover:bg-blue-100 border border-blue-300 px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
                >
                  Preview Audio
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: Deterministic Safety Hook Inspector */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {safetyHook?.guardrail_blocked ? (
                <ShieldAlert className="w-5 h-5 text-red-600" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
              )}
              <h3 className="text-lg font-bold text-slate-900">
                Safety Hook Inspector
              </h3>
            </div>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                safetyHook?.guardrail_blocked
                  ? "bg-red-50 text-red-700 border-red-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {safetyHook?.guardrail_blocked
                ? `INTERVENED (${safetyHook?.hook_triggered || "BLOCKED"})`
                : "ALL 3 RULES PASSED"}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-slate-600">
            Non-bypassable Python clinical guardrail executing after the AI agent and before DynamoDB persistence.
          </p>

          {/* 3-Rule Audit Table */}
          <div className="space-y-2.5">
            {auditLog.length > 0 ? (
              auditLog.map((rule) => {
                const blocked = rule.status === "BLOCKED";
                return (
                  <div
                    key={rule.rule_id}
                    className={`rounded-xl border p-3.5 ${
                      blocked
                        ? "bg-red-50/80 border-red-200"
                        : "bg-emerald-50/50 border-emerald-200/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-bold text-slate-900">
                        {rule.rule_name}
                      </span>
                      <span
                        className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                          blocked
                            ? "bg-red-600 text-white"
                            : "bg-emerald-600 text-white"
                        }`}
                      >
                        {rule.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {rule.detail}
                    </p>
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-slate-500">
                Run an analysis to inspect live rule verdicts.
              </p>
            )}
          </div>
        </div>

        {/* Prompt-Injection Live Test Button */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900">
              Judge Stress Test: Unsafe Salt-Water Hack
            </p>
            <p className="text-xs text-slate-600">
              Injects a prohibited salt/brine suggestion to prove Rule 2 intercepts it live.
            </p>
          </div>
          <button
            type="button"
            disabled={loading || testingHack}
            onClick={onTestSaltHack}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-red-700 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
          >
            {testingHack ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Flame className="w-4 h-4" />
            )}
            Test Unsafe Salt-Water Hack
          </button>
        </div>
      </div>
    </div>
  );
}
