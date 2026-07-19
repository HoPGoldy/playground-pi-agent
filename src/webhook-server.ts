import dotenvFlow from "dotenv-flow";
dotenvFlow.config();

import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { type AdoConfig } from "./tools/ado-client.js";
import { postPrComment } from "./tools/post-pr-comment.js";
import { setVote } from "./tools/set-vote.js";

const PORT = Number(process.env.PORT ?? 3000);
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;

// --- ADO profile ---

interface AdoProfile {
  id: string;
  displayName: string;
  emailAddress: string;
}

async function fetchReviewerId(pat: string, org: string): Promise<string> {
  const res = await fetch(`https://dev.azure.com/${org}/_apis/connectiondata?api-version=7.1-preview`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`:${pat}`).toString("base64")}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to fetch ADO connection data: ${res.status} ${text}`);
  }
  const data = (await res.json()) as { authenticatedUser: AdoProfile };
  return data.authenticatedUser.id;
}

// --- Webhook payload types ---

interface PrReviewerPayload {
  eventType: string;
  resource: {
    pullRequestId: number;
    reviewers?: Array<{ id: string; vote?: number }>;
    repository: {
      id: string;
      project: { name: string };
    };
    targetRefName?: string;
    sourceRefName?: string;
  };
  resourceContainers?: {
    collection?: { baseUrl?: string };
  };
}

// --- Main ---

const pat = process.env.ADO_PAT;
const org = process.env.ADO_ORG;

if (!pat) throw new Error("Missing required env var: ADO_PAT");
if (!org) throw new Error("Missing required env var: ADO_ORG");

console.log("Fetching ADO reviewer ID...");
const reviewerId = await fetchReviewerId(pat, org);
process.env.ADO_REVIEWER_ID = reviewerId;
console.log(`Reviewer ID: ${reviewerId}`);

const app = new Hono();
const handledPrs = new Set<string>();

app.post("/webhook", async (c) => {
  // Validate shared secret if configured
  if (WEBHOOK_SECRET) {
    const incoming = c.req.header("x-hub-signature") ?? c.req.header("shared-secret");
    if (incoming !== WEBHOOK_SECRET) {
      return c.text("Unauthorized", 401);
    }
  }

  const payload = await c.req.json<PrReviewerPayload>();
  console.log(`[webhook] eventType=${payload.eventType} prId=${payload.resource.pullRequestId}`);

  if (payload.eventType !== "git.pullrequest.updated") {
    return c.text("Ignored", 200);
  }

  const { pullRequestId, reviewers: rawReviewers, repository } = payload.resource;
  const reviewers = rawReviewers ?? [];
  const prId = String(pullRequestId);
  const project = repository.project.name;
  const repoId = repository.id;
  const config: AdoConfig = { org, project, repoId, pat };

  // Trigger review when bot is in the reviewer list
  if (!reviewers.some((r) => r.id === reviewerId)) {
    return c.text("Not my review", 200);
  }
  if (handledPrs.has(prId)) {
    return c.text("Already handled", 200);
  }
  handledPrs.add(prId);
  void handleReview(config, prId);
  return c.text("OK", 200);
});

async function handleReview(config: AdoConfig, prId: string): Promise<void> {
  // try {
  //   await postPrComment(config, prId, "稍等，我正在看");
  //   console.log(`[PR #${prId}] Posted initial comment`);
  // } catch (err) {
  //   console.error(`[PR #${prId}] Failed to post comment:`, err);
  // }

  await new Promise((resolve) => setTimeout(resolve, 1_000));

  // Determine vote based on review result. Currently hardcoded; replace with real logic.
  const vote: "approve" | "wait_for_author" = "approve";

  try {
    await setVote(config, prId, vote);
    console.log(`[PR #${prId}] Vote set to ${vote}`);
  } catch (err) {
    console.error(`[PR #${prId}] Failed to set vote:`, err);
  }

  // If not approved, remove from handled set so sourceRefUpdated can re-trigger
  if (vote !== "approve") {
    handledPrs.delete(prId);
    console.log(`[PR #${prId}] Removed from handled set, re-review on next push`);
  }
}

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`Webhook server listening on http://localhost:${PORT}`);
});
