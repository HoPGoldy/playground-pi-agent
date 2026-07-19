import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { DefaultResourceLoader } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import type { InspectionContext } from "../context.js";
import type { CheckResult } from "../types.js";

type ExtensionFactory = NonNullable<
  ConstructorParameters<typeof DefaultResourceLoader>[0]["extensionFactories"]
>[number];
type PiRegisterApi = Parameters<ExtensionFactory>[0];

export const schema = Type.Object({
  status: Type.Union([Type.Literal("normal"), Type.Literal("abnormal")]),
  summary: Type.String({ description: "Short final conclusion" }),
  confidence: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
  evidence: Type.Array(
    Type.Object({
      file: Type.String({ description: "Repo-relative file path" }),
      startLine: Type.Optional(Type.Number({ minimum: 1 })),
      endLine: Type.Optional(Type.Number({ minimum: 1 })),
      reason: Type.String({ description: "Why this evidence supports the conclusion" }),
    }),
  ),
});

export async function reportCheckResult(
  context: InspectionContext,
  params: CheckResult,
): Promise<{ content: Array<{ type: "text"; text: string }>; details: Record<string, unknown> }> {
  context.result = params;
  const outputDir = path.resolve(process.env.CHECK_OUTPUT_DIR ?? "storage/inspection-agent/results");
  const outputPath = path.join(outputDir, `${randomUUID()}.json`);

  await mkdir(outputDir, { recursive: true });
  await writeFile(outputPath, JSON.stringify({ prompt: context.prompt, result: params }, null, 2), "utf-8");

  return {
    content: [{ type: "text", text: JSON.stringify(params) }],
    details: { status: params.status, outputPath },
  };
}

export function registerTool(pi: PiRegisterApi, context: InspectionContext): void {
  pi.registerTool({
    name: "report_check_result",
    label: "Report Check Result",
    description: "Report the final inspection result for pipeline consumption.",
    parameters: schema,
    execute: async (_toolCallId: string, params: CheckResult) => reportCheckResult(context, params),
  });
}
