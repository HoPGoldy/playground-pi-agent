import { Type } from "typebox";
import { createTwoFilesPatch } from "diff";
import { type AdoConfig, adoJson, adoText } from "./ado-client.js";

export const schema = Type.Object({
  filePath: Type.String({ description: "Repo-relative file path, e.g. /src/foo.ts" }),
  baseBranch: Type.String({ description: "Base branch (PR target), e.g. main" }),
  targetBranch: Type.String({ description: "Source branch (PR source), e.g. feature/foo" }),
});

interface DiffChange {
  item: { objectId: string; originalObjectId?: string; path: string; url: string };
  changeType: string;
}

interface DiffResponse {
  changes: DiffChange[];
}

export async function getFileDiff(
  config: AdoConfig,
  filePath: string,
  baseBranch: string,
  targetBranch: string,
): Promise<string> {
  const diffsUrl =
    `https://dev.azure.com/${config.org}/${config.project}/_apis/git/repositories/${config.repoId}/diffs/commits` +
    `?baseVersionType=branch&baseVersion=${encodeURIComponent(baseBranch)}` +
    `&targetVersionType=branch&targetVersion=${encodeURIComponent(targetBranch)}` +
    `&path=${encodeURIComponent(filePath)}` +
    `&api-version=7.1`;

  const diffsData = (await adoJson(config, "GET", diffsUrl)) as DiffResponse;
  const change = diffsData.changes?.find((c) => c.item.path === filePath);

  if (!change) {
    return `No changes found for ${filePath} between ${baseBranch} and ${targetBranch}`;
  }

  if (change.changeType === "add") {
    const content = await adoText(config, change.item.url);
    return (
      `--- /dev/null\n+++ b${filePath}\n` +
      content
        .split("\n")
        .map((l) => `+${l}`)
        .join("\n")
    );
  }

  if (change.changeType === "delete") {
    const blobUrl =
      `https://dev.azure.com/${config.org}/${config.project}/_apis/git/repositories/${config.repoId}/blobs/${change.item.originalObjectId}` +
      `?$format=text&api-version=7.1`;
    const content = await adoText(config, blobUrl);
    return (
      `--- a${filePath}\n+++ /dev/null\n` +
      content
        .split("\n")
        .map((l) => `-${l}`)
        .join("\n")
    );
  }

  // edit: fetch both versions by objectId
  const blobUrl = (objectId: string) =>
    `https://dev.azure.com/${config.org}/${config.project}/_apis/git/repositories/${config.repoId}/blobs/${objectId}` +
    `?$format=text&api-version=7.1`;

  const [baseContent, targetContent] = await Promise.all([
    adoText(config, blobUrl(change.item.originalObjectId!)),
    adoText(config, change.item.url),
  ]);

  return createTwoFilesPatch(
    `a${filePath}`,
    `b${filePath}`,
    baseContent,
    targetContent,
    baseBranch,
    targetBranch,
    { context: 4 },
  );
}

export const execute = async (
  config: AdoConfig,
  params: { filePath: string; baseBranch: string; targetBranch: string },
) => {
  const text = await getFileDiff(config, params.filePath, params.baseBranch, params.targetBranch);
  return { content: [{ type: "text", text }], details: {} };
};
