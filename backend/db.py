"""
VialFreeze — DynamoDB Persistence & Conditional Safety Lock (ap-southeast-2)
Table: VialFreezeSessions (Partition key: session_id [String])
"""

from __future__ import annotations

import math
import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3
from botocore.exceptions import ClientError

AWS_REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
TABLE_NAME = os.environ.get("DYNAMODB_TABLE_NAME", "VialFreezeSessions")

_table = None


def _get_table():
    """Lazy-initialize the DynamoDB Table resource."""
    global _table
    if _table is None:
        dynamodb = boto3.resource("dynamodb", region_name=AWS_REGION)
        _table = dynamodb.Table(TABLE_NAME)
    return _table


def _to_dynamodb(obj: Any) -> Any:
    """Recursively convert Python floats to Decimal (DynamoDB rejects raw floats)."""
    if isinstance(obj, bool):
        return obj
    if isinstance(obj, float):
        if math.isnan(obj) or math.isinf(obj):
            return None
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: _to_dynamodb(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_to_dynamodb(v) for v in obj]
    return obj


def _from_dynamodb(obj: Any) -> Any:
    """Recursively convert DynamoDB Decimals back to JSON-serializable int/float."""
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    if isinstance(obj, dict):
        return {k: _from_dynamodb(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_from_dynamodb(v) for v in obj]
    return obj


def save_session(record: dict[str, Any]) -> dict[str, Any]:
    """
    Save an analysis session to VialFreezeSessions with dispatch_status='PENDING'.
    Converts all nested Python floats to Decimal before calling put_item.
    """
    item = dict(record)
    item.setdefault("session_id", f"vf-{uuid.uuid4().hex[:12]}")
    item.setdefault("created_at", datetime.now(timezone.utc).isoformat(timespec="milliseconds"))
    item["risk_status"] = str(item.get("risk_status", "RED")).upper()
    item["dispatch_status"] = "PENDING"

    ddb_item = _to_dynamodb(item)
    _get_table().put_item(Item=ddb_item)
    return _from_dynamodb(ddb_item)


def attempt_dispatch(session_id: str) -> tuple[int, dict[str, Any]]:
    """
    Atomically flip dispatch_status PENDING -> DISPATCHED using a database-level
    safety lock: ConditionExpression='risk_status <> :red AND dispatch_status = :pending'.
    Returns (http_status_code, response_body).
    """
    table = _get_table()
    now_iso = datetime.now(timezone.utc).isoformat(timespec="milliseconds")

    try:
        resp = table.update_item(
            Key={"session_id": session_id},
            UpdateExpression="SET dispatch_status = :dispatched, dispatched_at = :ts",
            ConditionExpression="risk_status <> :red AND dispatch_status = :pending",
            ExpressionAttributeValues={
                ":red": "RED",
                ":pending": "PENDING",
                ":dispatched": "DISPATCHED",
                ":ts": now_iso,
            },
            ReturnValues="ALL_NEW",
        )
        updated = _from_dynamodb(resp.get("Attributes", {}))
        return 200, {
            "status": "dispatched",
            "session_id": session_id,
            "dispatch_status": "DISPATCHED",
            "dispatched_at": now_iso,
            "session": updated,
        }
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code != "ConditionalCheckFailedException":
            raise

        # Distinguish why DynamoDB rejected the conditional update
        existing = table.get_item(Key={"session_id": session_id}).get("Item")
        if not existing:
            return 404, {
                "error": "SESSION_NOT_FOUND",
                "message": f"No thermal analysis session found for session_id '{session_id}'.",
                "session_id": session_id,
            }

        clean = _from_dynamodb(existing)
        if clean.get("risk_status") == "RED":
            max_vial = clean.get("planned_max_vial_c")
            if max_vial is None:
                max_vial = clean.get("max_vial_c")
            min_vial = clean.get("planned_min_vial_c")
            if min_vial is None:
                min_vial = clean.get("min_vial_c")

            is_heat = bool(clean.get("heat_breach")) or (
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
                "risk_status": clean.get("risk_status"),
                "dispatch_status": clean.get("dispatch_status"),
            }

        return 409, {
            "error": "ALREADY_DISPATCHED",
            "message": (
                f"Session '{session_id}' cannot be dispatched again "
                f"(current status: {clean.get('dispatch_status')})."
            ),
            "session_id": session_id,
            "risk_status": clean.get("risk_status"),
            "dispatch_status": clean.get("dispatch_status"),
        }


def list_recent_sessions(limit: int = 10) -> list[dict[str, Any]]:
    """Scan VialFreezeSessions and return the latest `limit` sessions sorted by created_at descending."""
    safe_limit = max(1, min(int(limit), 50))
    table = _get_table()

    items: list[dict[str, Any]] = []
    scan_kwargs: dict[str, Any] = {}
    while True:
        resp = table.scan(**scan_kwargs)
        items.extend(_from_dynamodb(i) for i in resp.get("Items", []))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key or len(items) >= 500:
            break
        scan_kwargs["ExclusiveStartKey"] = last_key

    items.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
    return items[:safe_limit]
