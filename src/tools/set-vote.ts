import { Type } from "typebox";
import { type AdoConfig, adoJson } from "./ado-client.js";

export const VOTE_VALUES = {
  approve: 10,
  approve_with_suggestions: 5,
  no_vote: 0,
  wait_for_author: -5,
  reject: -10,
} as const;

export type Vote = keyof typeof VOTE_VALUES;

export const schema = Type.Object({
  prId: Type.String({ description: "Pull request ID" }),
  vote: Type.Union(
    Object.keys(VOTE_VALUES).map((v) => Type.Literal(v as Vote)),
    { description: "approve | approve_with_suggestions | no_vote | wait_for_author | reject" },
  ),
});

export async function setVote(config: AdoConfig, prId: string, vote: Vote): Promise<string> {
  const reviewerId = process.env.ADO_REVIEWER_ID;
  if (!reviewerId) {
    throw new Error("ADO_REVIEWER_ID env var is required for set_vote");
  }

  const url =
    `https://dev.azure.com/${config.org}/${config.project}/_apis/git/repositories/${config.repoId}` +
    `/pullRequests/${prId}/reviewers/${reviewerId}?api-version=7.1`;

  await adoJson(config, "PUT", url, { vote: VOTE_VALUES[vote] });
  return `Vote set to "${vote}" on PR #${prId}`;
}

export const execute = async (config: AdoConfig, params: { prId: string; vote: Vote }) => {
  const text = await setVote(config, params.prId, params.vote);
  return { content: [{ type: "text", text }], details: {} };
};
