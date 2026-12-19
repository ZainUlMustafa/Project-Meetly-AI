import { createChatCacheKey, normalizeChatHistory } from "./chat_cache.ts";

const request = {
  userId: "user-1",
  message: "What decisions were made?",
  meetingId: "meeting-1",
  history: [],
  model: "primary",
  fallbackModel: "fallback",
};

Deno.test("chat cache keys are stable for identical requests", async () => {
  const first = await createChatCacheKey(request);
  const second = await createChatCacheKey(request);
  if (first !== second) throw new Error("Expected identical requests to produce the same cache key");
});

Deno.test("chat cache keys separate users, scopes, and history", async () => {
  const baseKey = await createChatCacheKey(request);
  const differentUser = await createChatCacheKey({ ...request, userId: "user-2" });
  const differentScope = await createChatCacheKey({ ...request, meetingId: null });
  const differentHistory = await createChatCacheKey({
    ...request,
    history: [{ role: "user", content: "Earlier question" }],
  });
  if (baseKey === differentUser) throw new Error("Cache keys must not be shared between users");
  if (baseKey === differentScope) throw new Error("Cache keys must separate meeting and corpus scope");
  if (baseKey === differentHistory) throw new Error("Cache keys must include conversation history");
});

Deno.test("chat history matches the context sent to Gemini", () => {
  const history = normalizeChatHistory([
    { role: "system", content: "Skip unsupported roles" },
    { role: "assistant", content: "Previous answer" },
    { role: "user", content: "  " },
    { role: "user", content: "Next question" },
  ]);
  if (history.length !== 2) throw new Error("Expected unsupported and empty history entries to be skipped");
  if (history[0].role !== "model") throw new Error("Assistant history should map to Gemini's model role");
  if (history[1].content !== "Next question") throw new Error("Expected user history to be retained");
});
