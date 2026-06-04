import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  ClaimRecord,
  EvidenceRecord,
  EvidenceType,
  GateSuggestion,
  TaskRecord,
  VerificationReport,
} from './models.js';

interface StartTaskInput {
  goal: string;
  agent?: string;
  repoPath?: string;
  acceptance?: string[];
}

interface AddEvidenceInput {
  taskId: string;
  type: EvidenceType;
  summary: string;
  data?: unknown;
}

interface AddClaimInput {
  taskId: string;
  text: string;
}

interface LinkClaimEvidenceInput {
  claimId: string;
  evidenceId: string;
}

interface VerifyInput {
  taskId?: string;
}

interface SuggestGatesInput {
  taskId?: string;
  files?: string[];
}

function now(): string {
  return new Date().toISOString();
}

function id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function parseJsonArray(value: string): string[] {
  const parsed = JSON.parse(value) as unknown;
  return Array.isArray(parsed) ? parsed.map(String) : [];
}

function parseJson(value: string): unknown {
  return JSON.parse(value);
}

export class ProofLedger {
  private constructor(private readonly db: Database.Database) {}

  static open(dbPath: string): ProofLedger {
    mkdirSync(dirname(dbPath), { recursive: true });
    const db = new Database(dbPath);
    const ledger = new ProofLedger(db);
    ledger.migrate();
    return ledger;
  }

  close(): void {
    this.db.close();
  }

  startTask(input: StartTaskInput): TaskRecord {
    if (!input.goal.trim()) {
      throw new Error('Task goal is required');
    }
    const task: TaskRecord = {
      id: id('task'),
      goal: input.goal.trim(),
      agent: input.agent?.trim() || 'unknown-agent',
      repoPath: input.repoPath || process.cwd(),
      acceptance: input.acceptance ?? [],
      createdAt: now(),
    };
    this.db
      .prepare(
        'insert into tasks (id, goal, agent, repo_path, acceptance_json, created_at) values (?, ?, ?, ?, ?, ?)'
      )
      .run(task.id, task.goal, task.agent, task.repoPath, JSON.stringify(task.acceptance), task.createdAt);
    this.db.prepare('insert into meta (key, value) values (?, ?) on conflict(key) do update set value=excluded.value').run(
      'active_task_id',
      task.id
    );
    return task;
  }

  addEvidence(input: AddEvidenceInput): EvidenceRecord {
    this.requireTask(input.taskId);
    if (!input.summary.trim()) {
      throw new Error('Evidence summary is required');
    }
    const evidence: EvidenceRecord = {
      id: id('ev'),
      taskId: input.taskId,
      type: input.type,
      summary: input.summary.trim(),
      data: input.data ?? {},
      createdAt: now(),
    };
    this.db
      .prepare('insert into evidence (id, task_id, type, summary, data_json, created_at) values (?, ?, ?, ?, ?, ?)')
      .run(evidence.id, evidence.taskId, evidence.type, evidence.summary, JSON.stringify(evidence.data), evidence.createdAt);
    return evidence;
  }

  addClaim(input: AddClaimInput): ClaimRecord {
    this.requireTask(input.taskId);
    if (!input.text.trim()) {
      throw new Error('Claim text is required');
    }
    const claim: ClaimRecord = {
      id: id('claim'),
      taskId: input.taskId,
      text: input.text.trim(),
      createdAt: now(),
    };
    this.db.prepare('insert into claims (id, task_id, text, created_at) values (?, ?, ?, ?)').run(
      claim.id,
      claim.taskId,
      claim.text,
      claim.createdAt
    );
    return claim;
  }

  linkClaimEvidence(input: LinkClaimEvidenceInput): void {
    this.requireClaim(input.claimId);
    this.requireEvidence(input.evidenceId);
    this.db
      .prepare('insert or ignore into claim_evidence (claim_id, evidence_id, created_at) values (?, ?, ?)')
      .run(input.claimId, input.evidenceId, now());
  }

  status(): { activeTask: TaskRecord | null } {
    const row = this.db.prepare('select value from meta where key = ?').get('active_task_id') as { value: string } | undefined;
    return { activeTask: row ? this.getTask(row.value) : null };
  }

  verify(input: VerifyInput = {}): VerificationReport {
    const task = input.taskId ? this.getTask(input.taskId) : this.status().activeTask;
    if (!task) {
      throw new Error('No active task. Run proofledger task start first.');
    }
    const claims = this.listClaims(task.id).map((claim) => {
      const evidence = this.listEvidenceForClaim(claim.id);
      return {
        ...claim,
        status: evidence.length > 0 ? ('verified' as const) : ('unverified' as const),
        evidence,
      };
    });
    const evidenceCount = this.listEvidence(task.id).length;
    const verifiedClaims = claims.filter((claim) => claim.status === 'verified').length;
    const unverifiedClaims = claims.length - verifiedClaims;
    return {
      task,
      status: unverifiedClaims === 0 ? 'verified' : 'blocked',
      claims,
      summary: {
        totalClaims: claims.length,
        verifiedClaims,
        unverifiedClaims,
        evidenceCount,
      },
    };
  }

  suggestGates(input: SuggestGatesInput = {}): GateSuggestion[] {
    const task = input.taskId ? this.getTask(input.taskId) : this.status().activeTask;
    const goal = task?.goal.toLowerCase() ?? '';
    const files = input.files ?? [];
    const gates: GateSuggestion[] = [
      {
        id: 'task-goal-recorded',
        description: 'A concrete task goal must be recorded.',
        reason: 'Agents drift when the original user goal is not pinned.',
      },
      {
        id: 'claims-must-have-evidence',
        description: 'Every completion claim must be linked to at least one evidence item.',
        reason: 'Prevents ungrounded “done” statements.',
      },
    ];

    if (files.includes('package.json') || goal.includes('npm') || goal.includes('test')) {
      gates.push({
        id: 'node-tests',
        description: 'Run the Node.js project test or build command and record the output.',
        reason: 'package.json or task wording indicates a Node/TypeScript project.',
      });
    }
    if (files.some((file) => /readme|docs?\//i.test(file)) || goal.includes('readme') || goal.includes('doc')) {
      gates.push({
        id: 'docs-changed',
        description: 'Record documentation file changes as evidence.',
        reason: 'The task mentions documentation or documentation files are present.',
      });
    }
    if (files.some((file) => /pyproject\.toml|pytest\.ini|requirements\.txt/i.test(file))) {
      gates.push({
        id: 'python-tests',
        description: 'Run pytest or the project Python test command and record the output.',
        reason: 'Python project markers were detected.',
      });
    }
    return gates;
  }

  listTasks(): TaskRecord[] {
    const rows = this.db.prepare('select * from tasks order by created_at desc').all() as TaskRow[];
    return rows.map(rowToTask);
  }

  listEvidence(taskId: string): EvidenceRecord[] {
    const rows = this.db.prepare('select * from evidence where task_id = ? order by created_at asc').all(taskId) as EvidenceRow[];
    return rows.map(rowToEvidence);
  }

  listClaims(taskId: string): ClaimRecord[] {
    const rows = this.db.prepare('select * from claims where task_id = ? order by created_at asc').all(taskId) as ClaimRow[];
    return rows.map(rowToClaim);
  }

  getTask(taskId: string): TaskRecord | null {
    const row = this.db.prepare('select * from tasks where id = ?').get(taskId) as TaskRow | undefined;
    return row ? rowToTask(row) : null;
  }

  private listEvidenceForClaim(claimId: string): EvidenceRecord[] {
    const rows = this.db
      .prepare(
        `select e.* from evidence e
         join claim_evidence ce on ce.evidence_id = e.id
         where ce.claim_id = ?
         order by e.created_at asc`
      )
      .all(claimId) as EvidenceRow[];
    return rows.map(rowToEvidence);
  }

  private requireTask(taskId: string): void {
    if (!this.getTask(taskId)) throw new Error(`Task not found: ${taskId}`);
  }

  private requireClaim(claimId: string): void {
    const row = this.db.prepare('select id from claims where id = ?').get(claimId);
    if (!row) throw new Error(`Claim not found: ${claimId}`);
  }

  private requireEvidence(evidenceId: string): void {
    const row = this.db.prepare('select id from evidence where id = ?').get(evidenceId);
    if (!row) throw new Error(`Evidence not found: ${evidenceId}`);
  }

  private migrate(): void {
    this.db.exec(`
      create table if not exists tasks (
        id text primary key,
        goal text not null,
        agent text not null,
        repo_path text not null,
        acceptance_json text not null,
        created_at text not null
      );
      create table if not exists evidence (
        id text primary key,
        task_id text not null references tasks(id),
        type text not null,
        summary text not null,
        data_json text not null,
        created_at text not null
      );
      create table if not exists claims (
        id text primary key,
        task_id text not null references tasks(id),
        text text not null,
        created_at text not null
      );
      create table if not exists claim_evidence (
        claim_id text not null references claims(id),
        evidence_id text not null references evidence(id),
        created_at text not null,
        primary key (claim_id, evidence_id)
      );
      create table if not exists meta (
        key text primary key,
        value text not null
      );
    `);
  }
}

interface TaskRow {
  id: string;
  goal: string;
  agent: string;
  repo_path: string;
  acceptance_json: string;
  created_at: string;
}

interface EvidenceRow {
  id: string;
  task_id: string;
  type: EvidenceType;
  summary: string;
  data_json: string;
  created_at: string;
}

interface ClaimRow {
  id: string;
  task_id: string;
  text: string;
  created_at: string;
}

function rowToTask(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    goal: row.goal,
    agent: row.agent,
    repoPath: row.repo_path,
    acceptance: parseJsonArray(row.acceptance_json),
    createdAt: row.created_at,
  };
}

function rowToEvidence(row: EvidenceRow): EvidenceRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    type: row.type,
    summary: row.summary,
    data: parseJson(row.data_json),
    createdAt: row.created_at,
  };
}

function rowToClaim(row: ClaimRow): ClaimRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    text: row.text,
    createdAt: row.created_at,
  };
}
