import React from "react";
import {
  Lock,
  ShieldCheck,
  Send,
  RefreshCw,
  Database,
  AlertOctagon,
  CheckCircle2,
} from "lucide-react";

function formatShortTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function DispatchAuditPanel({
  sessionId = null,
  riskStatus = "GREEN",
  dispatchStatus = "PENDING",
  dispatchFeedback = null,
  alertFeedback = null,
  sessions = [],
  onConfirmDispatch,
  onSendAlert,
  onRefreshSessions,
  dispatching = false,
  sendingAlert = false,
  loadingSessions = false,
}) {
  const isRed = String(riskStatus || "").toUpperCase() === "RED";
  const isDispatched = String(dispatchStatus || "").toUpperCase() === "DISPATCHED";

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-5">
      {/* Top Action Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-700" />
            <h3 className="text-lg font-bold text-slate-900">
              DynamoDB Dispatch Gate &amp; Audit Log
            </h3>
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            Active Session:{" "}
            <code className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-800">
              {sessionId || "None yet"}
            </code>{" "}
            • Enforced by{" "}
            <code className="font-mono text-xs text-blue-800 whitespace-nowrap">
              ConditionExpression: risk_status &lt;&gt; :red
            </code>
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!sessionId || dispatching}
            onClick={onConfirmDispatch}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50 ${
              isRed
                ? "bg-red-600 hover:bg-red-700 text-white"
                : isDispatched
                ? "bg-emerald-700 text-white"
                : "bg-emerald-600 hover:bg-emerald-700 text-white"
            }`}
          >
            {dispatching ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : isRed ? (
              <Lock className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            {isDispatched ? "Dispatched" : "Confirm Carrier Dispatch"}
          </button>

          <button
            type="button"
            disabled={!sessionId || sendingAlert}
            onClick={onSendAlert}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            {sendingAlert ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            Send PHC Alert (SNS)
          </button>

          <button
            type="button"
            disabled={loadingSessions}
            onClick={onRefreshSessions}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loadingSessions ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live Dispatch Feedback Banner (409 Conflict vs 200 OK) */}
      {dispatchFeedback && (
        <div
          className={`rounded-xl border-2 p-4 flex items-start gap-3 ${
            dispatchFeedback.statusCode === 200
              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
              : "bg-red-50 border-red-300 text-red-950"
          }`}
        >
          {dispatchFeedback.statusCode === 200 ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertOctagon className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <p className="text-sm font-extrabold">
              {dispatchFeedback.statusCode === 200
                ? "200 OK — Dispatched"
                : `${dispatchFeedback.statusCode || 409} Conflict — Blocked by DynamoDB Conditional Write`}
            </p>
            <p className="text-xs sm:text-sm opacity-90">{dispatchFeedback.message}</p>
          </div>
        </div>
      )}

      {/* SNS Alert Feedback */}
      {alertFeedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs sm:text-sm text-blue-950 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">
            {alertFeedback.sent
              ? `SNS Alert Published — Message ID: ${alertFeedback.sns_message_id}`
              : `SNS Alert Status: ${alertFeedback.status} (${alertFeedback.reason || alertFeedback.error || "Local mode"})`}
          </span>
        </div>
      )}

      {/* Recent Sessions Audit Table */}
      <div className="overflow-x-auto -mx-2 px-2">
        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <th className="py-2.5 pr-3 font-bold">Session ID</th>
              <th className="py-2.5 px-3 font-bold">Clinic / Location</th>
              <th className="py-2.5 px-3 font-bold">Ambient</th>
              <th className="py-2.5 px-3 font-bold">Risk</th>
              <th className="py-2.5 px-3 font-bold">Dispatch</th>
              <th className="py-2.5 pl-3 font-bold text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {sessions.length > 0 ? (
              sessions.map((row) => {
                const rowRed = String(row.risk_status || "").toUpperCase() === "RED";
                const rowDisp = String(row.dispatch_status || "").toUpperCase() === "DISPATCHED";
                return (
                  <tr key={row.session_id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 pr-3 font-mono text-xs text-slate-700">
                      {row.session_id}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {row.location || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {row.ambient_temp_c !== undefined && row.ambient_temp_c !== null
                        ? `${Number(row.ambient_temp_c).toFixed(1)}°C`
                        : "—"}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          rowRed
                            ? "bg-red-100 text-red-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {row.risk_status || "—"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          rowDisp
                            ? "bg-blue-100 text-blue-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {row.dispatch_status || "PENDING"}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right text-xs text-slate-500 whitespace-nowrap">
                      {formatShortTime(row.created_at)}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={6} className="py-6 text-center text-sm text-slate-500">
                  No recorded sessions yet—run a thermal check to log your first session.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
