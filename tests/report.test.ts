import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProofLedger } from '../src/ledger.js';
import { renderMarkdownReport } from '../src/report.js';

let dir: string;
let ledger: ProofLedger;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'proofledger-report-'));
  ledger = ProofLedger.open(join(dir, '.proofledger', 'proofledger.db'));
});

afterEach(() => {
  ledger.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Markdown handoff report', () => {
  it('renders verified and unverified claims separately with evidence summaries', () => {
    const task = ledger.startTask({ goal: 'Prepare release', agent: 'claude-code', repoPath: dir });
    const ev = ledger.addEvidence({
      taskId: task.id,
      type: 'command_output',
      summary: 'npm test exited 0',
      data: { command: 'npm test', exitCode: 0 },
    });
    const verified = ledger.addClaim({ taskId: task.id, text: 'Tests passed' });
    ledger.addClaim({ taskId: task.id, text: 'Release uploaded' });
    ledger.linkClaimEvidence({ claimId: verified.id, evidenceId: ev.id });

    const markdown = renderMarkdownReport(ledger.verify({ taskId: task.id }));

    expect(markdown).toContain('# ProofLedger Handoff');
    expect(markdown).toContain('Status: BLOCKED');
    expect(markdown).toContain('✅ Tests passed');
    expect(markdown).toContain('npm test exited 0');
    expect(markdown).toContain('⚠️ Release uploaded');
  });
});
