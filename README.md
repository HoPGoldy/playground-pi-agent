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
