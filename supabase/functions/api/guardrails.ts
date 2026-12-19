export function isSafetyBlockedResponse(response: unknown): boolean {
  if (!response || typeof response !== "object" || Array.isArray(response)) return false;
  const responseRecord = response as Record<string, unknown>;
  const feedback = responseRecord.promptFeedback;
  const blockReason = feedback && typeof feedback === "object"
    ? (feedback as Record<string, unknown>).blockReason
    : undefined;
  const candidates = responseRecord.candidates;
  const firstCandidate = Array.isArray(candidates) ? candidates[0] : undefined;
  const finishReason = firstCandidate && typeof firstCandidate === "object"
    ? (firstCandidate as Record<string, unknown>).finishReason
    : undefined;
  return Boolean(blockReason && String(blockReason) !== "BLOCK_REASON_UNSPECIFIED") ||
    ["SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"].includes(String(finishReason));
}

export function isSafetyBlockedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const details = error as { code?: number | string; status?: number | string; message?: string };
  const isBadRequest = Number(details.status) === 400 || Number(details.code) === 400;
  const message = String(details.message ?? error).toLowerCase();
  return isBadRequest &&
    ["safety", "blocked", "prohibited_content", "blocklist"].some((term) => message.includes(term));
}
