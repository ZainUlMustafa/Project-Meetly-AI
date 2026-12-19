export type ChatHistoryEntry = {
  role: string;
  content: string;
};

export type NormalizedChatHistoryEntry = {
  role: "user" | "model";
  content: string;
};

type CacheKeyInput = {
  userId: string;
  message: string;
  meetingId: string | null;
  history: NormalizedChatHistoryEntry[];
  model: string;
  fallbackModel: string;
};

export function normalizeChatHistory(history: ChatHistoryEntry[]): NormalizedChatHistoryEntry[] {
  return history.slice(-20).flatMap((item) => {
    if (!["user", "assistant", "model"].includes(item.role) || !item.content.trim()) return [];
    return [{
      role: item.role === "assistant" || item.role === "model" ? "model" as const : "user" as const,
      content: item.content.slice(0, 8000),
    }];
  });
}

export async function createChatCacheKey(input: CacheKeyInput): Promise<string> {
  const serialized = JSON.stringify({
    version: "chat-response-v2",
    userId: input.userId,
    meetingId: input.meetingId,
    message: input.message,
    history: input.history,
    model: input.model,
    fallbackModel: input.fallbackModel,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
