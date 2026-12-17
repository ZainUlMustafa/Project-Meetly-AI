import unittest
from unittest.mock import patch

from google.genai.errors import ClientError
from google.genai import types

from backend import app as flask_app
from backend.services import gemini_agent


class FakeModels:
    def __init__(self, primary_error=None):
        self.primary_error = primary_error
        self.calls = []

    def generate_content(self, *, model, **request):
        self.calls.append((model, request))
        if model == gemini_agent.MODEL_NAME and self.primary_error:
            raise self.primary_error
        return {"model": model}


class FakeClient:
    def __init__(self, primary_error=None):
        self.models = FakeModels(primary_error)


def api_error(code, message):
    return ClientError(code=code, response_json={"error": {"code": code, "message": message}})


class GeminiFallbackTests(unittest.TestCase):
    def test_unavailable_primary_retries_with_fallback(self):
        client = FakeClient(
            api_error(
                404,
                "models/gemini-3.5-flash-lite is not found or is not supported",
            )
        )

        response, model_used, fallback_used = gemini_agent._generate_content(
            client,
            model_name=gemini_agent.MODEL_NAME,
            contents="test",
        )

        self.assertEqual(model_used, gemini_agent.FALLBACK_MODEL_NAME)
        self.assertTrue(fallback_used)
        self.assertEqual(response["model"], gemini_agent.FALLBACK_MODEL_NAME)
        self.assertEqual(
            [call[0] for call in client.models.calls],
            [gemini_agent.MODEL_NAME, gemini_agent.FALLBACK_MODEL_NAME],
        )

    def test_quota_errors_do_not_trigger_fallback(self):
        client = FakeClient(api_error(429, "Quota exceeded"))

        with self.assertRaises(ClientError):
            gemini_agent._generate_content(
                client,
                model_name=gemini_agent.MODEL_NAME,
                contents="test",
            )

        self.assertEqual([call[0] for call in client.models.calls], [gemini_agent.MODEL_NAME])

    def test_unrelated_bad_request_does_not_trigger_fallback(self):
        client = FakeClient(api_error(400, "Invalid response schema"))

        with self.assertRaises(ClientError):
            gemini_agent._generate_content(
                client,
                model_name=gemini_agent.MODEL_NAME,
                contents="test",
            )

        self.assertEqual([call[0] for call in client.models.calls], [gemini_agent.MODEL_NAME])

    def test_analysis_endpoint_reports_fallback_model(self):
        meeting = {
            "id": "meeting-id",
            "title": "Sample",
            "file_path": "meeting-id/sample.txt",
        }
        insights = {
            "summary": "A concise summary",
            "decisions": [],
            "action_items": [],
            "topics": [],
        }
        with (
            patch.object(flask_app.supabase_client, "get_meeting", return_value=meeting),
            patch.object(
                flask_app.supabase_client,
                "download_transcript",
                return_value=b"[00:00:00 - 00:00:01] (S1): Hello.\n",
            ),
            patch.object(
                flask_app.gemini_agent,
                "analyze_transcript",
                return_value=(insights, gemini_agent.FALLBACK_MODEL_NAME, True),
            ),
            patch.object(
                flask_app.supabase_client,
                "update_meeting",
                return_value={**meeting, "summary": insights["summary"]},
            ),
        ):
            response = flask_app.app.test_client().post(
                "/api/meetings/meeting-id/analyze"
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json["fallback_used"])
        self.assertEqual(response.json["model_used"], gemini_agent.FALLBACK_MODEL_NAME)

    def test_chat_reports_fallback_model(self):
        class ChatModels:
            def generate_content(self, *, model, **request):
                if model == gemini_agent.MODEL_NAME:
                    raise api_error(
                        404,
                        "models/gemini-3.5-flash-lite is not found",
                    )
                return type(
                    "Response",
                    (),
                    {"function_calls": [], "candidates": [], "text": "Grounded answer."},
                )()

        client = type("Client", (), {"models": ChatModels()})()
        with patch.object(gemini_agent, "_client", return_value=(client, types)):
            response = gemini_agent.chat("What happened?", None, [])

        self.assertEqual(response["answer"], "Grounded answer.")
        self.assertTrue(response["fallback_used"])
        self.assertEqual(response["model_used"], gemini_agent.FALLBACK_MODEL_NAME)


if __name__ == "__main__":
    unittest.main()
