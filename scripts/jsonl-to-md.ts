#!/usr/bin/env tsx
/**
 * Convert a pi agent session JSONL file to a readable Markdown document.
 * Usage: tsx scripts/jsonl-to-md.ts <session.jsonl> [output.md]
 */

import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";

// ── Types ────────────────────────────────────────────────────────────────────

type ContentPart =
  | { type: "text"; text: string }
  | { type: "thinking"; thinking: string; thinkingSignature: string }
  | { type: "toolCall"; id: string; name: string; arguments: Record<string, unknown> }
  | { type: "image_url"; image_url: { url: string } };

interface Message {
  role: "user" | "assistant" | "toolResult";
  content: ContentPart[];
  timestamp: number;
  // assistant-only
  api?: string;
  provider?: string;
  model?: string;
  usage?: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    totalTokens: number;
    cost: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
  };
  stopReason?: string;
  responseId?: string;
  // toolResult-only
  toolCallId?: string;
  toolName?: string;
  isError?: boolean;
  details?: Record<string, unknown>;
}

type Event =
  | { type: "session"; version: number; id: string; timestamp: string; cwd: string }
  | {
      type: "model_change";
      id: string;
      parentId: string | null;
      timestamp: string;
      provider: string;
      modelId: string;
    }
  | { type: "thinking_level_change"; id: string; parentId: string; timestamp: string; thinkingLevel: string }
  | { type: "message"; id: string; parentId: string; timestamp: string; message: Message };

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(ts: number | string): string {
  return new Date(ts).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

function formatCost(n: number): string {
  return `$${n.toFixed(6)}`;
}

// ── Rendering ────────────────────────────────────────────────────────────────

function renderUserMessage(msg: Message): string {
  const parts: string[] = ["**User**"];
  for (const part of msg.content) {
    if (part.type === "text") {
      parts.push(part.text.trimEnd());
    }
  }
  return parts.join("\n\n");
}

function renderAssistantMessage(msg: Message, toolResultMap: Map<string, Message>): string {
  const parts: string[] = [];

  for (const part of msg.content) {
    if (part.type === "thinking") {
      parts.push(`**Assistant** *(thinking)*\n\n${part.thinking.trimEnd()}`);
    } else if (part.type === "toolCall") {
      const args = JSON.stringify(part.arguments, null, 2);
      let block = `**Tool call** · \`${part.name}\`\n\`\`\`json\n${args}\n\`\`\``;
      const result = toolResultMap.get(part.id);
      if (result) {
        const status = result.isError ? "✗" : "✓";
        const resultText = result.content
          .filter((c): c is { type: "text"; text: string } => c.type === "text")
          .map((c) => c.text.trimEnd())
          .join("\n");
        block += `\n\n**Result** ${status}\n\`\`\`\n${resultText}\n\`\`\``;
      }
      parts.push(block);
    } else if (part.type === "text" && part.text.trim()) {
      parts.push(`**Assistant**\n\n${part.text.trimEnd()}`);
    }
  }

  return parts.join("\n\n");
}

// ── Main ─────────────────────────────────────────────────────────────────────

function convert(inputPath: string): string {
  const raw = readFileSync(inputPath, "utf-8");
  const lines = raw.split("\n").filter((l) => l.trim());
  const events: Event[] = lines.map((l) => JSON.parse(l));

  const sections: string[] = [];

  // Header metadata
  const sessionEvent = events.find((e) => e.type === "session") as
    | Extract<Event, { type: "session" }>
    | undefined;
  const modelChangeEvent = events.find((e) => e.type === "model_change") as
    | Extract<Event, { type: "model_change" }>
    | undefined;
  const thinkingEvent = events.find((e) => e.type === "thinking_level_change") as
    | Extract<Event, { type: "thinking_level_change" }>
    | undefined;

  const sessionId = sessionEvent?.id ?? "unknown";
  const startedAt = sessionEvent ? formatTime(sessionEvent.timestamp) : "?";
  const model = modelChangeEvent ? `${modelChangeEvent.provider}/${modelChangeEvent.modelId}` : "?";
  const thinking = thinkingEvent ? thinkingEvent.thinkingLevel : "?";
  const cwd = sessionEvent?.cwd ?? "?";

  sections.push(
    `# Session \`${sessionId}\`\n\n` +
      `| | |\n|---|---|\n` +
      `| **Started** | ${startedAt} |\n` +
      `| **Model** | ${model} |\n` +
      `| **Thinking** | ${thinking} |\n` +
      `| **cwd** | \`${cwd}\` |`,
  );

  // Walk messages in order, grouping by turns
  const msgEvents = events.filter((e) => e.type === "message") as Extract<Event, { type: "message" }>[];

  let turnIndex = 0;
  let totalTokens = 0;
  let totalCost = 0;

  let i = 0;
  while (i < msgEvents.length) {
    const ev = msgEvents[i];
    const msg = ev.message;

    if (msg.role !== "user") {
      i++;
      continue;
    }

    turnIndex++;
    const turnTime = formatTime(msg.timestamp);
    const turnParts: string[] = [`## Turn ${turnIndex} · ${turnTime}`];

    turnParts.push(renderUserMessage(msg));
    i++;

    // Collect all messages for this turn (until next user message)
    const turnMsgs: Message[] = [];
    while (i < msgEvents.length && msgEvents[i].message.role !== "user") {
      turnMsgs.push(msgEvents[i].message);
      i++;
    }

    // Build toolCallId -> toolResult map for this turn
    const toolResultMap = new Map<string, Message>();
    for (const m of turnMsgs) {
      if (m.role === "toolResult" && m.toolCallId) {
        toolResultMap.set(m.toolCallId, m);
      }
    }

    // Render assistant messages (tool results are merged in)
    let turnTokens = 0;
    let turnCost = 0;
    for (const m of turnMsgs) {
      if (m.role === "assistant") {
        turnParts.push(renderAssistantMessage(m, toolResultMap));
        if (m.usage) {
          turnTokens += m.usage.totalTokens;
          turnCost += m.usage.cost.total;
          totalTokens += m.usage.totalTokens;
          totalCost += m.usage.cost.total;
        }
      }
    }

    if (turnTokens > 0) {
      turnParts.push(`*Tokens: ${turnTokens} | Cost: ${formatCost(turnCost)}*`);
    }

    sections.push(turnParts.join("\n\n"));
  }

  // Summary
  sections.push(
    `## Summary\n\n` +
      `| | |\n|---|---|\n` +
      `| **Turns** | ${turnIndex} |\n` +
      `| **Total tokens** | ${totalTokens} |\n` +
      `| **Total cost** | ${formatCost(totalCost)} |`,
  );

  return sections.join("\n\n---\n\n");
}

// ── Entry ────────────────────────────────────────────────────────────────────

const [, , inputArg, outputArg] = process.argv;

if (!inputArg) {
  console.error("Usage: tsx scripts/jsonl-to-md.ts <session.jsonl> [output.md]");
  process.exit(1);
}

const inputPath = resolve(inputArg);
const outputPath = outputArg ? resolve(outputArg) : inputPath.replace(/\.jsonl$/, ".md");

const md = convert(inputPath);
writeFileSync(outputPath, md, "utf-8");
console.log(`Written to ${outputPath}`);
