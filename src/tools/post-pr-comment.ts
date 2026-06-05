import { Type } from "typebox";
import { type AdoConfig, adoJson } from "./ado-client.js";

export const schema = Type.Object({
  prId: Type.String({ description: "Pull request ID" }),
  content: Type.String({ description: "Comment text" }),
  filePath: Type.Optional(
    Type.String({ description: "Repo-relative file path for inline comment, e.g. /src/foo.ts" }),
  ),
  line: Type.Optional(Type.Number({ description: "Line number for inline comment (requires filePath)" })),
});

export async function postPrComment(
  config: AdoConfig,
  prId: string,
  content: string,
  filePath?: string,
  line?: number,
): Promise<string> {
  const url =
    `https://dev.azure.com/${config.org}/${config.project}/_apis/git/repositories/${config.repoId}` +
    `/pullRequests/${prId}/threads?api-version=7.1`;

  const body: Record<string, unknown> = {
    comments: [{ content, commentType: 1 }],
    status: "active",
  };

  if (filePath && line !== undefined) {
    body.threadContext = {
      filePath,
      rightFileStart: { line, offset: 1 },
      rightFileEnd: { line, offset: 1 },
    };
  }

  const result = (await adoJson(config, "POST", url, body)) as { id: number };
  const location = filePath ? ` on ${filePath}:${line}` : "";
  return `Posted comment thread #${result.id}${location}`;
}

export const execute = async (
  config: AdoConfig,
  params: { prId: string; content: string; filePath?: string; line?: number },
) => {
  const text = await postPrComment(config, params.prId, params.content, params.filePath, params.line);
  return { content: [{ type: "text", text }], details: {} };
};
