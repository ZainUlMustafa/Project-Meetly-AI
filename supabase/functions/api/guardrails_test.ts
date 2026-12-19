import { isSafetyBlockedError, isSafetyBlockedResponse } from "./guardrails.ts";

Deno.test("detects provider safety-blocked responses", () => {
  if (!isSafetyBlockedResponse({ candidates: [{ finishReason: "SAFETY" }] })) {
    throw new Error("Expected safety finish reason to be blocked");
  }
  if (!isSafetyBlockedResponse({ promptFeedback: { blockReason: "SAFETY" } })) {
    throw new Error("Expected blocked prompt feedback to be detected");
  }
});

Deno.test("allows ordinary model responses", () => {
  if (isSafetyBlockedResponse({ candidates: [{ finishReason: "STOP" }] })) {
    throw new Error("Expected a normally completed response to pass");
  }
});

Deno.test("recognizes safety errors without masking unrelated bad requests", () => {
  if (!isSafetyBlockedError({ status: 400, message: "Request blocked due to safety violations" })) {
    throw new Error("Expected provider safety errors to be recognized");
  }
  if (isSafetyBlockedError({ status: 400, message: "Invalid request configuration" })) {
    throw new Error("Expected unrelated client errors to remain ordinary errors");
  }
});
