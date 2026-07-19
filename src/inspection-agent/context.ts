import path from "node:path";
import type { CheckResult } from "./types.js";

export interface InspectionContext {
  cwd: string;
  prompt: string;
  result?: CheckResult;
}

export function createInspectionContext(): InspectionContext {
  const cwd = path.resolve(process.env.TARGET_REPO_DIR ?? process.cwd());
  const prompt = process.env.CHECK_PROMPT?.trim();

  if (!prompt) {
    throw new Error("Missing required env var: CHECK_PROMPT");
  }

  return {
    cwd,
    prompt,
  };
}
