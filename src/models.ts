export type EvidenceType =
  | 'command_output'
  | 'file_diff'
  | 'test_result'
  | 'browser_check'
  | 'api_response'
  | 'user_confirmation'
  | 'external_url'
  | 'deployment_status'
  | 'note';

export interface TaskRecord {
  id: string;
  goal: string;
  agent: string;
  repoPath: string;
  acceptance: string[];
  createdAt: string;
}

export interface EvidenceRecord {
  id: string;
  taskId: string;
  type: EvidenceType;
  summary: string;
  data: unknown;
  createdAt: string;
}

export interface ClaimRecord {
  id: string;
  taskId: string;
  text: string;
  createdAt: string;
}

export interface GateSuggestion {
  id: string;
  description: string;
  reason: string;
}

export interface VerifiedClaim extends ClaimRecord {
  status: 'verified' | 'unverified';
  evidence: EvidenceRecord[];
}

export interface VerificationReport {
  task: TaskRecord;
  status: 'verified' | 'blocked';
  claims: VerifiedClaim[];
  summary: {
    totalClaims: number;
    verifiedClaims: number;
    unverifiedClaims: number;
    evidenceCount: number;
  };
}
