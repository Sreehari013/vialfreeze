"""
VialFreeze — Amazon SNS Freeze Alerts & Amazon Polly Voice Cues (ap-southeast-2)
"""

from __future__ import annotations

import base64
import os
import re
from typing import Any

import boto3

AWS_REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "").strip()
SUPPORTED_LANGUAGES = {"en-IN", "hi-IN"}

_sns_client = None
_polly_client = None


def _get_sns_client():
    global _sns_client
    if _sns_client is None:
        _sns_client = boto3.client("sns", region_name=AWS_REGION)
    return _sns_client


def _get_polly_client():
    global _polly_client
    if _polly_client is None:
        _polly_client = boto3.client("polly", region_name=AWS_REGION)
    return _polly_client


def _safe_sns_subject(raw: str) -> str:
    """Amazon SNS subjects must be <= 100 chars with no newlines."""
    clean = re.sub(r"[\r\n]+", " ", str(raw)).strip()
    return clean[:95]


def _clean_for_speech(text: str, max_chars: int = 600) -> str:
    """Strip Markdown symbols so Polly speaks clean clinical English/Hindi."""
    if not text:
        return ""
    cleaned = re.sub(r"[*_`#]+", "", str(text))
    cleaned = re.sub(r"\b1\s+min\b", "1 minute", cleaned)
    cleaned = re.sub(r"\bmin\b", "minutes", cleaned)
    cleaned = re.sub(r"\b1\s+sec\b", "1 second", cleaned)
    cleaned = re.sub(r"\bsec\b", "seconds", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_chars].strip()


def send_freeze_alert(
    session: dict[str, Any],
    force: bool = False,
    topic_arn: str | None = None,
    sns_client: Any = None,
) -> dict[str, Any]:
    """
    Publish a concise structured cold-chain alert to SNS topic VialFreezeAlerts
    when risk_status is RED (or when force=True via the 'Send PHC Alert' button).
    Returns sns_message_id for UI verification without ever crashing /analyze.
    """
    data = session if isinstance(session, dict) else {}
    risk = str(data.get("risk_status") or "").upper()

    if risk != "RED" and not force:
        return {
            "sent": False,
            "sns_message_id": None,
            "status": "skipped_not_red",
            "reason": f"risk_status is {risk or 'UNKNOWN'}",
        }

    arn = (SNS_TOPIC_ARN if topic_arn is None else str(topic_arn)).strip()
    if not arn:
        return {
            "sent": False,
            "sns_message_id": None,
            "status": "skipped_no_topic_arn",
            "reason": "SNS_TOPIC_ARN environment variable is not configured.",
        }

    loc = str(data.get("location") or "Unknown Clinic")
    ambient = data.get("ambient_temp_c")
    vaccines = data.get("vaccines") or []
    sid = data.get("session_id") or "unsaved"
    min_planned = data.get("min_vial_temp_planned_c")
    hook = data.get("hook_triggered")

    temp_tag = f" ({ambient}°C)" if ambient is not None else ""
    subject = _safe_sns_subject(f"VialFreeze {risk or 'ALERT'}: {loc}{temp_tag}")

    lines = [
        f"VialFreeze Cold-Chain Safety Alert ({risk or 'MANUAL'})",
        f"Session ID: {sid}",
        f"Clinic / Location: {loc}",
        f"Ambient Temperature: {ambient}°C" if ambient is not None else "Ambient Temperature: N/A",
        f"Vaccines: {', '.join(str(v) for v in vaccines) if vaccines else 'N/A'}",
        (
            f"Predicted Min Vial Temp: {min_planned}°C"
            if min_planned is not None
            else "Predicted Min Vial Temp: N/A"
        ),
    ]
    if hook:
        lines.append(f"Safety Hook Triggered: {hook}")
    lines.append(
        "Action: Hold unsafe dispatch and follow VialFreeze Cool Water Pack / conditioning protocol."
    )
    message = "\n".join(lines)

    try:
        client = sns_client or _get_sns_client()
        resp = client.publish(TopicArn=arn, Subject=subject, Message=message)
        return {
            "sent": True,
            "sns_message_id": resp.get("MessageId"),
            "status": "published",
            "topic_arn": arn,
        }
    except Exception as exc:
        return {
            "sent": False,
            "sns_message_id": None,
            "status": "error",
            "error": str(exc)[:200],
        }


def generate_voice_cue(
    advisory_short: str,
    language: str = "en-IN",
    polly_client: Any = None,
) -> dict[str, Any]:
    """
    Synthesize a browser-ready MP3 voice cue using Amazon Polly VoiceId='Aditi'
    (supports clear Indian English 'en-IN' and Hindi 'hi-IN').
    Returns a direct 'data:audio/mpeg;base64,...' URI to eliminate S3/CORS issues.
    """
    lang = str(language or "en-IN").strip()
    if lang not in SUPPORTED_LANGUAGES:
        lang = "en-IN"

    clean_text = _clean_for_speech(advisory_short)
    if not clean_text:
        return {
            "generated": False,
            "audio_data_uri": None,
            "voice_id": "Aditi",
            "language": lang,
            "status": "skipped_empty_text",
        }

    try:
        client = polly_client or _get_polly_client()
        resp = client.synthesize_speech(
            Text=clean_text,
            OutputFormat="mp3",
            VoiceId="Aditi",
            LanguageCode=lang,
            Engine="standard",
        )
        stream = resp["AudioStream"]
        try:
            audio_bytes = stream.read()
        finally:
            stream.close()

        b64_str = base64.b64encode(audio_bytes).decode("ascii")
        return {
            "generated": True,
            "audio_data_uri": f"data:audio/mpeg;base64,{b64_str}",
            "voice_id": "Aditi",
            "language": lang,
            "bytes": len(audio_bytes),
            "status": "ok",
        }
    except Exception as exc:
        return {
            "generated": False,
            "audio_data_uri": None,
            "voice_id": "Aditi",
            "language": lang,
            "status": "error",
            "error": str(exc)[:200],
        }
