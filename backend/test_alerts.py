import base64
import io
import json
from alerts import generate_voice_cue, send_freeze_alert


class FakeSNS:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.calls = []

    def publish(self, TopicArn: str, Subject: str, Message: str):
        if self.fail:
            raise RuntimeError("SNS AccessDenied")
        assert len(Subject) <= 100
        assert "\n" not in Subject and "\r" not in Subject
        self.calls.append({"TopicArn": TopicArn, "Subject": Subject, "Message": Message})
        return {"MessageId": "sns-test-999"}


class FakeAudioStream(io.BytesIO):
    def __init__(self, payload: bytes):
        super().__init__(payload)
        self.closed_flag = False

    def close(self):
        self.closed_flag = True
        super().close()


class FakePolly:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.last_stream = None

    def synthesize_speech(self, Text: str, OutputFormat: str, VoiceId: str, LanguageCode: str, Engine: str):
        if self.fail:
            raise RuntimeError("Polly Unavailable")
        assert OutputFormat == "mp3"
        assert VoiceId == "Aditi"
        assert Engine == "standard"
        assert "**" not in Text
        self.last_stream = FakeAudioStream(b"MOCK_MP3_AUDIO")
        return {"AudioStream": self.last_stream}


TEST_ARN = "arn:aws:sns:ap-southeast-2:888879628933:VialFreezeAlerts"


def test_sns_publishes_on_red_and_skips_on_green():
    sns = FakeSNS()
    red = send_freeze_alert(
        {"session_id": "vf-1", "location": "Leh, Ladakh", "ambient_temp_c": -15.6, "vaccines": ["HepB"], "risk_status": "RED"},
        topic_arn=TEST_ARN,
        sns_client=sns,
    )
    assert red["sent"] is True
    assert red["sns_message_id"] == "sns-test-999"

    green = send_freeze_alert({"session_id": "vf-2", "risk_status": "GREEN"}, topic_arn=TEST_ARN, sns_client=sns)
    assert green["sent"] is False
    assert green["status"] == "skipped_not_red"

    forced = send_freeze_alert(
        {"session_id": "vf-2", "location": "Gorakhpur", "risk_status": "GREEN"},
        force=True,
        topic_arn=TEST_ARN,
        sns_client=sns,
    )
    assert forced["sent"] is True


def test_sns_long_subject_and_missing_arn_and_error():
    sns = FakeSNS()
    long_loc = "Very Long Rural Primary Health Centre Name\n" * 10
    res = send_freeze_alert({"location": long_loc, "ambient_temp_c": -12.0, "risk_status": "RED"}, topic_arn=TEST_ARN, sns_client=sns)
    assert res["sent"] is True

    no_arn = send_freeze_alert({"risk_status": "RED"}, topic_arn="", sns_client=sns)
    assert no_arn["status"] == "skipped_no_topic_arn"

    err = send_freeze_alert({"risk_status": "RED"}, topic_arn=TEST_ARN, sns_client=FakeSNS(fail=True))
    assert err["sent"] is False and err["status"] == "error"


def test_polly_voice_cue_en_hi_and_fallback():
    polly = FakePolly()
    en = generate_voice_cue("**Alert:** Hold dispatch in Leh.", language="en-IN", polly_client=polly)
    assert en["generated"] is True
    assert en["audio_data_uri"].startswith("data:audio/mpeg;base64,")
    assert base64.b64decode(en["audio_data_uri"].split(",", 1)[1]) == b"MOCK_MP3_AUDIO"
    assert polly.last_stream.closed_flag is True

    hi = generate_voice_cue("सतर्क रहें, कूल वॉटर पैक उपयोग करें।", language="hi-IN", polly_client=polly)
    assert hi["language"] == "hi-IN" and hi["generated"] is True

    fallback_lang = generate_voice_cue("Test cue", language="fr-FR", polly_client=polly)
    assert fallback_lang["language"] == "en-IN"

    empty = generate_voice_cue("   ", polly_client=polly)
    assert empty["status"] == "skipped_empty_text"

    err = generate_voice_cue("Alert!", polly_client=FakePolly(fail=True))
    assert err["generated"] is False and err["status"] == "error"
    json.dumps({"en": en, "err": err}, allow_nan=False)
