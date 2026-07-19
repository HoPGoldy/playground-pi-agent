export type CheckStatus = "normal" | "abnormal";

export interface EvidenceItem {
  file: string;
  startLine?: number;
  endLine?: number;
  reason: string;
}

export interface CheckResult {
  status: CheckStatus;
  summary: string;
  confidence?: number;
  evidence: EvidenceItem[];
}
