import dotenvFlow from "dotenv-flow";
dotenvFlow.config();
import {
  createAgentSession,
  DefaultResourceLoader,
  getAgentDir,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const settingsManager = SettingsManager.inMemory({
  defaultProvider: "deepseek",
  defaultModel: "deepseek-v4-pro",
});

const resourceLoader = new DefaultResourceLoader({
  cwd: process.cwd(),
  agentDir: getAgentDir(),
  settingsManager,
  noContextFiles: true,
  noSkills: true,
  noPromptTemplates: true,
  extensionFactories: [
    (pi) => {
      pi.registerTool({
        name: "echo",
        label: "Echo",
        description: "Output a message to the console.",
        parameters: Type.Object({
          message: Type.String({ description: "The message to output." }),
        }),
        execute: async (_toolCallId, params) => {
          console.log(`[echo] ${params.message}`);
          return {
            content: [{ type: "text", text: params.message }],
            details: {},
          };
        },
      });
    },
  ],
  systemPromptOverride: () =>
    `You are a time-aware agent. When given the current time, inspect the minute value.

Rules:
- Extract the minute number from the time string.
- If the minute number (written as a string) contains any odd digit (1, 3, 5, 7, or 9), call the echo tool with message "hello".
- If all digits in the minute number are even (0, 2, 4, 6, 8), call the echo tool with message "world".

Examples:
- minute 13 → digits 1 and 3, both odd → echo("hello")
- minute 24 → digits 2 and 4, both even → echo("world")
- minute 30 → digits 3 and 0; 3 is odd → echo("hello")
- minute 00 → digits 0 and 0, both even → echo("world")

Always respond by calling the echo tool exactly once. Do not output any other text.`,
});

await resourceLoader.reload();

const { session } = await createAgentSession({
  resourceLoader,
  tools: ["echo"],
  sessionManager: SessionManager.open(
    "storage/timer-agent-sessions/hello-world.jsonl",
    "storage/timer-agent-sessions",
  ),
  settingsManager,
});

await session.bindExtensions({});

session.subscribe((event) => {
  if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
    process.stdout.write(event.assistantMessageEvent.delta);
  }
});

function tick() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString();
  const minute = now.getMinutes().toString().padStart(2, "0");
  console.log(`\n[timer] ${timeStr}  (minute: ${minute})`);
  session.prompt(`Current time: ${timeStr}`).catch((err: unknown) => {
    console.error("[timer] Prompt error:", err);
  });
}

tick();
setInterval(tick, 60_000);
