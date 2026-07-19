import dotenvFlow from "dotenv-flow";
dotenvFlow.config();

import {
  createAgentSession,
  DefaultResourceLoader,
  getAgentDir,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import { createInspectionContext } from "./context.js";
import * as reportCheckResultTool from "./tools/report-check-result.js";

const context = createInspectionContext();

const settingsManager = SettingsManager.inMemory({
  defaultProvider: "deepseek",
  defaultModel: "deepseek-v4-pro",
});

const resourceLoader = new DefaultResourceLoader({
  cwd: context.cwd,
  agentDir: getAgentDir(),
  settingsManager,
  noPromptTemplates: true,
  extensionFactories: [
    (pi) => {
      reportCheckResultTool.registerTool(pi, context);
    },
  ],
  systemPromptOverride: () => `You are a repository inspection agent running inside CI.

Your job is to inspect the checked-out repository and determine whether the requested check is normal or abnormal.

Rules:
- Use the built-in local read and bash tools to inspect the repository.
- Search and read only what is needed to support the conclusion.
- Do not guess based on weak signals when stronger evidence can be gathered with the tools.
- You must call report_check_result exactly once as your final action.
- Do not output any free-form final answer outside that tool call.
- Mark status as abnormal when you find concrete evidence of a likely defect, inconsistency, missing safeguard, or suspicious implementation related to the requested check.
- Mark status as normal only when the available evidence supports the implementation and you did not find a meaningful anomaly.
- The summary must be concise and evidence must cite concrete files.
`,
});

await resourceLoader.reload();

const { session } = await createAgentSession({
  resourceLoader,
  tools: ["read", "bash", "report_check_result"],
  settingsManager,
});

await session.bindExtensions({});

session.subscribe((event) => {
  if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
    process.stdout.write(event.assistantMessageEvent.delta);
  }
});

await session.prompt(context.prompt);

if (!context.result) {
  throw new Error("Inspection agent finished without calling report_check_result");
}

process.exit(0);
