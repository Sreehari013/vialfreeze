"""
VialFreeze — Local Dev HTTP Server (for testing while AWS account is pending verification)
Runs your exact lambda_handler.py locally on http://localhost:8000 with an in-memory
DynamoDB safety lock enforcing ConditionExpression: risk_status <> :red AND dispatch_status = :pending.
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

os.environ.setdefault("ENABLE_BEDROCK_AGENT", "false")

import db
import lambda_handler

# In-memory local table matching DynamoDB VialFreezeSessions behavior
_LOCAL_STORE: dict[str, dict] = {}


def _local_save_session(record: dict) -> dict:
    item = dict(record)
    item.setdefault("session_id", f"vf-{uuid.uuid4().hex[:12]}")
    item.setdefault("created_at", datetime.now(timezone.utc).isoformat(timespec="milliseconds"))
    item["risk_status"] = str(item.get("risk_status", "RED")).upper()
    item["dispatch_status"] = "PENDING"
    _LOCAL_STORE[item["session_id"]] = item
    return dict(item)


def _local_attempt_dispatch(session_id: str):
    item = _LOCAL_STORE.get(session_id)
    if not item:
        return 404, {
            "error": "SESSION_NOT_FOUND",
            "message": f"No thermal analysis session found for session_id '{session_id}'.",
            "session_id": session_id,
        }
    if item.get("risk_status") == "RED":
        max_vial = item.get("planned_max_vial_c")
        if max_vial is None:
            max_vial = item.get("max_vial_c")
        min_vial = item.get("planned_min_vial_c")
        if min_vial is None:
            min_vial = item.get("min_vial_c")

        is_heat = bool(item.get("heat_breach")) or (
            max_vial is not None and float(max_vial) > 8.0
        )
        if is_heat:
            breach_reason = "heat excursion > +8.0°C predicted"
        elif min_vial is not None and float(min_vial) <= 0.0:
            breach_reason = "freeze breach predicted"
        else:
            breach_reason = "thermal safety breach predicted"

        return 409, {
            "error": "DISPATCH_BLOCKED_UNSAFE_RED",
            "message": (
                "DynamoDB conditional safety lock physically rejected this dispatch: "
                f"risk_status is RED ({breach_reason}). Switch to the recommended "
                "safe protocol and re-analyze before dispatching."
            ),
            "session_id": session_id,
            "risk_status": item.get("risk_status"),
            "dispatch_status": item.get("dispatch_status"),
        }
    if item.get("dispatch_status") != "PENDING":
        return 409, {
            "error": "ALREADY_DISPATCHED",
            "message": f"Session '{session_id}' has already been dispatched.",
            "session_id": session_id,
            "risk_status": item.get("risk_status"),
            "dispatch_status": item.get("dispatch_status"),
        }
    now_iso = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
    item["dispatch_status"] = "DISPATCHED"
    item["dispatched_at"] = now_iso
    return 200, {
        "status": "dispatched",
        "session_id": session_id,
        "dispatch_status": "DISPATCHED",
        "dispatched_at": now_iso,
        "session": dict(item),
    }


def _local_list_recent_sessions(limit: int = 10):
    safe_limit = max(1, min(int(limit), 50))
    items = list(_LOCAL_STORE.values())
    items.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
    return items[:safe_limit]


# Patch lambda_handler's DB calls to use the local in-memory lock
lambda_handler.save_session = _local_save_session
lambda_handler.attempt_dispatch = _local_attempt_dispatch
lambda_handler.list_recent_sessions = _local_list_recent_sessions
db.save_session = _local_save_session
db.attempt_dispatch = _local_attempt_dispatch
db.list_recent_sessions = _local_list_recent_sessions
lambda_handler.generate_voice_cue = lambda text, language="en-IN": {
    "generated": False,
    "audio_data_uri": None,
    "voice_id": "Aditi",
    "language": language,
    "status": "local_preview",
}


class LocalHandler(BaseHTTPRequestHandler):
    def _handle(self, method: str):
        parsed = urlparse(self.path)
        qparams = {k: v[0] for k, v in parse_qs(parsed.query).items()}
        length = int(self.headers.get("Content-Length", "0") or "0")
        body = self.rfile.read(length).decode("utf-8") if length > 0 else ""

        event = {
            "requestContext": {"http": {"method": method}},
            "rawPath": parsed.path,
            "queryStringParameters": qparams or None,
            "body": body,
        }
        resp = lambda_handler.lambda_handler(event)
        status = int(resp.get("statusCode", 200))
        resp_body = resp.get("body", "{}").encode("utf-8")

        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.end_headers()
        self.wfile.write(resp_body)

    def do_OPTIONS(self):
        self._handle("OPTIONS")

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8000), LocalHandler)
    print("VialFreeze local backend running at http://localhost:8000 (Ctrl+C to stop)")
    server.serve_forever()
