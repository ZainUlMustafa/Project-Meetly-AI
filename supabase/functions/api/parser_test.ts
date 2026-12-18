import { chunkTranscript, parseTranscript } from "./parser.ts";

Deno.test("parseTranscript accepts a final newline and extracts speakers", () => {
  const parsed = parseTranscript(
    "[00:00:01 - 00:00:02] (A): Hello\n[00:00:03 - 00:00:04] (B): Hi\n",
  );
  if (parsed.duration_seconds !== 4) throw new Error("Expected duration to use the last end time");
  if (parsed.speakers.join(",") !== "A,B") throw new Error("Expected unique speakers in order");
  if (parsed.utterances[0].start_seconds !== 1) throw new Error("Expected timestamp conversion");
});

Deno.test("chunkTranscript overlaps adjacent windows", () => {
  const lines = Array.from({ length: 16 }, (_, index) => {
    const time = String(index).padStart(2, "0");
    return `[00:00:${time} - 00:00:${time}] (A): line ${index}`;
  }).join("\n");
  const chunks = chunkTranscript(parseTranscript(lines).utterances, 15, 3);
  if (chunks.length !== 2) throw new Error("Expected two overlapping chunks");
  if (!chunks[0].content.includes("(A): line 12")) throw new Error("First chunk should include its final turns");
  if (!chunks[1].content.includes("(A): line 12")) throw new Error("Second chunk should start with the overlap");
  if (!chunks[1].content.includes("(A): line 15")) throw new Error("Second chunk should include the final turn");
});

Deno.test("parseTranscript rejects out-of-order utterances", () => {
  let rejected = false;
  try {
    parseTranscript(
      "[00:00:02 - 00:00:03] (A): Later\n[00:00:01 - 00:00:02] (A): Earlier",
    );
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Expected out-of-order lines to fail validation");
});
