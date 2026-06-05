/**
 * Manual test CLI for ADO tools.
 *
 * Usage:
 *   tsx src/test-tools.ts get-file-diff <filePath> <baseBranch> <targetBranch>
 *   tsx src/test-tools.ts search-code <query> [maxResults]
 *   tsx src/test-tools.ts post-pr-comment <prId> <content> [filePath] [line]
 *   tsx src/test-tools.ts set-vote <prId> <vote>
 *
 * Required env vars (all commands):
 *   ADO_ORG, ADO_PROJECT, ADO_REPO_ID, ADO_PAT
 *
 * Required for set-vote:
 *   ADO_REVIEWER_ID
 */

import dotenvFlow from "dotenv-flow";
dotenvFlow.config();

import readline from "node:readline";
import { getAdoConfig } from "./tools/ado-client.js";
import { getFileDiff } from "./tools/get-file-diff.js";
import { searchCode } from "./tools/search-code.js";
import { postPrComment } from "./tools/post-pr-comment.js";
import { setVote, VOTE_VALUES, type Vote } from "./tools/set-vote.js";

function printUsage() {
  console.log(`
ADO Tools Test CLI

Usage:
  tsx src/test-tools.ts <command> [args...]

Commands:
  get-file-diff <filePath> <baseBranch> <targetBranch>
    Fetch and display the file content at both branches.
    Example: tsx src/test-tools.ts get-file-diff /src/foo.ts main feature/my-branch

  search-code <query> [maxResults]
    Search code across the repository.
    Example: tsx src/test-tools.ts search-code "TODO" 10

  post-pr-comment <prId> <content> [filePath] [line]
    Post a comment on a PR (write operation — requires confirmation).
    Example: tsx src/test-tools.ts post-pr-comment 42 "Looks good"
    Example: tsx src/test-tools.ts post-pr-comment 42 "Fix this" /src/foo.ts 15

  set-vote <prId> <vote>
    Set reviewer vote on a PR (write operation — requires confirmation).
    Vote values: ${Object.keys(VOTE_VALUES).join(" | ")}
    Example: tsx src/test-tools.ts set-vote 42 approve
`);
}

async function confirm(message: string): Promise<boolean> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`${message} (y/N) `, (answer) => {
      rl.close();
      resolve(answer.toLowerCase() === "y");
    });
  });
}

const [, , command, ...args] = process.argv;

if (!command) {
  printUsage();
  process.exit(0);
}

try {
  const config = getAdoConfig();

  switch (command) {
    case "get-file-diff": {
      const [filePath, baseBranch, targetBranch] = args;
      if (!filePath || !baseBranch || !targetBranch) {
        console.error("Usage: get-file-diff <filePath> <baseBranch> <targetBranch>");
        process.exit(1);
      }
      console.log(`Fetching diff for ${filePath} (${baseBranch} → ${targetBranch})...\n`);
      const result = await getFileDiff(config, filePath, baseBranch, targetBranch);
      console.log(result);
      break;
    }

    case "search-code": {
      const [query, maxResultsStr] = args;
      if (!query) {
        console.error("Usage: search-code <query> [maxResults]");
        process.exit(1);
      }
      const maxResults = maxResultsStr ? parseInt(maxResultsStr, 10) : 20;
      console.log(`Searching for "${query}" (max ${maxResults})...\n`);
      const result = await searchCode(config, query, maxResults);
      console.log(result);
      break;
    }

    case "post-pr-comment": {
      const [prId, content, filePath, lineStr] = args;
      if (!prId || !content) {
        console.error("Usage: post-pr-comment <prId> <content> [filePath] [line]");
        process.exit(1);
      }
      const line = lineStr ? parseInt(lineStr, 10) : undefined;
      const location = filePath ? ` (inline at ${filePath}:${line})` : "";
      console.log(`About to post comment on PR #${prId}${location}:`);
      console.log(`  "${content}"`);
      const ok = await confirm("Proceed?");
      if (!ok) {
        console.log("Aborted.");
        process.exit(0);
      }
      const result = await postPrComment(config, prId, content, filePath, line);
      console.log(result);
      break;
    }

    case "set-vote": {
      const [prId, vote] = args;
      if (!prId || !vote) {
        console.error(`Usage: set-vote <prId> <vote>\nVotes: ${Object.keys(VOTE_VALUES).join(" | ")}`);
        process.exit(1);
      }
      if (!(vote in VOTE_VALUES)) {
        console.error(`Invalid vote "${vote}". Valid values: ${Object.keys(VOTE_VALUES).join(" | ")}`);
        process.exit(1);
      }
      console.log(`About to set vote "${vote}" on PR #${prId}`);
      const ok = await confirm("Proceed?");
      if (!ok) {
        console.log("Aborted.");
        process.exit(0);
      }
      const result = await setVote(config, prId, vote as Vote);
      console.log(result);
      break;
    }

    default:
      console.error(`Unknown command: ${command}`);
      printUsage();
      process.exit(1);
  }
} catch (err) {
  console.error("Error:", err instanceof Error ? err.message : err);
  process.exit(1);
}
