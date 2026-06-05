import { Type } from "typebox";
import { type AdoConfig, adoJson } from "./ado-client.js";

export const schema = Type.Object({
  query: Type.String({ description: "Search query string" }),
  maxResults: Type.Optional(
    Type.Number({ description: "Maximum results to return (default 20)", minimum: 1, maximum: 100 }),
  ),
});

interface SearchResult {
  fileName: string;
  path: string;
  repository: { name: string };
  versions: Array<{ branchName: string }>;
  matches: {
    content?: Array<{ line: number; column: number; charOffset: number; length: number }>;
  };
}

interface SearchResponse {
  count: number;
  results: SearchResult[];
}

export async function searchCode(config: AdoConfig, query: string, maxResults = 20): Promise<string> {
  const url =
    `https://almsearch.dev.azure.com/${config.org}/${config.project}/_apis/search/codesearchresults` +
    `?api-version=7.1`;

  const body = {
    searchText: query,
    $skip: 0,
    $top: maxResults,
    filters: {
      Project: [config.project],
      Repository: [config.repoId],
    },
    $orderBy: null,
    includeFacets: false,
  };

  const response = (await adoJson(config, "POST", url, body)) as SearchResponse;

  if (response.count === 0) {
    return `No results found for query: ${query}`;
  }

  const lines = [`Found ${response.count} result(s) for "${query}":\n`];
  for (const result of response.results) {
    const branch = result.versions?.[0]?.branchName ?? "unknown";
    const matchedLines = result.matches?.content?.map((m) => m.line).join(", ") ?? "unknown";
    lines.push(`  ${result.path} (branch: ${branch}, lines: ${matchedLines})`);
  }

  return lines.join("\n");
}

export const execute = async (config: AdoConfig, params: { query: string; maxResults?: number }) => {
  const text = await searchCode(config, params.query, params.maxResults);
  return { content: [{ type: "text", text }], details: {} };
};
