# playground-pi-agent

Playground for experimenting with `@earendil-works/pi-coding-agent`.

## timer-agent

Every minute, sends the current time to an agent. The agent calls `echo("hello")` if the minute number contains any odd digit (1/3/5/7/9), or `echo("world")` if all digits are even.

### Prerequisites

- Node.js 22+
- pnpm

### Setup

```bash
pnpm install
```

### Run

```bash
DEEPSEEK_API_KEY=sk-... npx tsx timer-agent.ts
```

To use a different provider, change `defaultProvider` and `defaultModel` in `timer-agent.ts` and set the corresponding environment variable. See [pi provider docs](https://pi.dev/docs/latest/providers) for supported providers and their env vars.

## webhook-server

Listens for Azure DevOps PR review requests and responds automatically: posts a comment immediately, then approves after 60 seconds.

### How it works

1. ADO sends a `ms.vss-code.git-pullrequest-reviewers-updated` webhook event when you are added as a reviewer.
2. Server posts "稍等，我正在看" to the PR thread.
3. After 60 seconds, sets your vote to `approve`.

Repo context (`project`, `repoId`) is extracted from the webhook payload automatically — no per-repo configuration needed.

### Setup

Create a `.env.local` file (or set env vars):

```bash
ADO_ORG=medalsoftinc       # your ADO organization name
ADO_PAT=...                # Personal Access Token (Code: Read & Write, PR: Read & Write)
WEBHOOK_SECRET=...         # optional; set the same value in ADO webhook config
PORT=3000                  # optional; defaults to 3000
```

Expose locally with ngrok:

```bash
ngrok http 3000
```

Register the webhook in each ADO repo:

- **Project Settings → Service Hooks → New subscription → Web Hooks**
- Event: `Pull request reviewer(s) updated`
- URL: `https://<ngrok-url>/webhook`
- Secret: value of `WEBHOOK_SECRET` (if set)

### Run

```bash
npx tsx src/webhook-server.ts
```

```bash
docker buildx build --platform linux/amd64 -t tdcdaidev.azurecr.io/ado-pr-agent:latest .
```

```bash
docker run -p 3000:3000 --env-file .env.local tdcdaidev.azurecr.io/ado-pr-agent:latest
```

```bash
docker push tdcdaidev.azurecr.io/ado-pr-agent:latest
```

## inspection-agent

Runs a single prompt-driven repository inspection inside CI or locally. The agent uses pi's built-in local `read` and `bash` tools to inspect the checked-out repo, then reports a structured result of `normal` or `abnormal`.

### What it does

- uses built-in `bash` to search the local repository
- uses built-in `read` to inspect relevant files
- writes the final structured result to a random JSON file under `storage/inspection-agent/results/`

### Required env vars

- `CHECK_PROMPT`: inspection request, for example `检查双 token 机制是否存在异常`

### Optional env vars

- `TARGET_REPO_DIR`: target git repository path to inspect; defaults to current working directory
- `CHECK_OUTPUT_DIR`: custom output directory for result JSON files
- `PI_PROVIDER`: override model provider
- `PI_MODEL`: override model id

### Run locally

```bash
TARGET_REPO_DIR='/workspace/serviceme-frontend' \
CHECK_PROMPT='检查双 token 机制是否存在异常' \
npx tsx src/inspection-agent/index.ts
```

Exit code semantics:

- `0`: inspection completed and wrote a result file, regardless of whether the conclusion is `normal` or `abnormal`

### Azure DevOps Pipeline example

```yaml
steps:
- checkout: self
	fetchDepth: 0

- task: NodeTool@0
	inputs:
		versionSpec: '22.x'

- script: pnpm install --frozen-lockfile
	displayName: Install dependencies

- script: |
		TARGET_REPO_DIR='$(Build.SourcesDirectory)' \
		CHECK_PROMPT='检查双 token 机制是否存在异常' \
		npx tsx src/inspection-agent/index.ts
	displayName: Run inspection agent
```
