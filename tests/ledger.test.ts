import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProofLedger } from '../src/ledger.js';

let dir: string;
let ledger: ProofLedger;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'proofledger-'));
  ledger = ProofLedger.open(join(dir, '.proofledger', 'proofledger.db'));
});

afterEach(() => {
  ledger.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('ProofLedger core workflow', () => {
  it('starts a task and records normalized acceptance criteria', () => {
    const task = ledger.startTask({
      goal: 'Fix login bug',
      agent: 'codex',
      repoPath: dir,
      acceptance: ['tests pass', 'no secrets'],
    });

    expect(task.id).toMatch(/^task_/);
    expect(task.goal).toBe('Fix login bug');
    expect(task.agent).toBe('codex');
    expect(task.acceptance).toEqual(['tests pass', 'no secrets']);
    expect(ledger.status().activeTask?.id).toBe(task.id);
  });

  it('records evidence, claims, links them, and verifies linked claims', () => {
    const task = ledger.startTask({ goal: 'Update README', agent: 'hermes', repoPath: dir });
    const evidence = ledger.addEvidence({
      taskId: task.id,
      type: 'command_output',
      summary: 'npm test passed',
      data: { command: 'npm test', exitCode: 0, stdout: '2 passed' },
    });
    const claim = ledger.addClaim({ taskId: task.id, text: 'Tests passed' });

    ledger.linkClaimEvidence({ claimId: claim.id, evidenceId: evidence.id });
    const report = ledger.verify({ taskId: task.id });

    expect(report.status).toBe('verified');
    expect(report.claims).toHaveLength(1);
    expect(report.claims[0]).toMatchObject({ text: 'Tests passed', status: 'verified' });
    expect(report.summary.verifiedClaims).toBe(1);
    expect(report.summary.unverifiedClaims).toBe(0);
  });

  it('marks claims without evidence as unverified and exits with blocked status', () => {
    const task = ledger.startTask({ goal: 'Ship feature', agent: 'claude-code', repoPath: dir });
    ledger.addClaim({ taskId: task.id, text: 'Feature is complete' });

    const report = ledger.verify({ taskId: task.id });

    expect(report.status).toBe('blocked');
    expect(report.summary.unverifiedClaims).toBe(1);
    expect(report.claims[0].status).toBe('unverified');
  });

  it('suggests default gates from repository files and task wording', () => {
    const task = ledger.startTask({
      goal: 'Change README and run tests',
      agent: 'codex',
      repoPath: dir,
    });

    const gates = ledger.suggestGates({ taskId: task.id, files: ['package.json', 'README.md'] });

    expect(gates.map((gate) => gate.id)).toEqual(
      expect.arrayContaining(['task-goal-recorded', 'claims-must-have-evidence', 'node-tests', 'docs-changed'])
    );
  });
});
