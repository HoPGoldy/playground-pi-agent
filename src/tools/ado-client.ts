export interface AdoConfig {
  org: string;
  project: string;
  repoId: string;
  pat: string;
}

export function getAdoConfig(): AdoConfig {
  const org = process.env.ADO_ORG;
  const project = process.env.ADO_PROJECT;
  const repoId = process.env.ADO_REPO_ID;
  const pat = process.env.ADO_PAT;

  const missing = [
    !org && "ADO_ORG",
    !project && "ADO_PROJECT",
    !repoId && "ADO_REPO_ID",
    !pat && "ADO_PAT",
  ].filter(Boolean);

  if (missing.length > 0) {
    throw new Error(`Missing required env vars: ${missing.join(", ")}`);
  }

  return { org: org!, project: project!, repoId: repoId!, pat: pat! };
}

function authHeader(pat: string): string {
  return `Basic ${Buffer.from(`:${pat}`).toString("base64")}`;
}

export async function adoJson(
  config: AdoConfig,
  method: string,
  url: string,
  body?: unknown,
): Promise<unknown> {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: authHeader(config.pat),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ADO ${method} ${url} → ${res.status}: ${text}`);
  }

  return res.json();
}

export async function adoText(config: AdoConfig, url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { Authorization: authHeader(config.pat) },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ADO GET ${url} → ${res.status}: ${text}`);
  }

  return res.text();
}
