#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ProofLedger } from './ledger.js';
import { renderMarkdownReport } from './report.js';
import type { EvidenceType } from './models.js';

function dbPath(path?: string): string {
  return path ?? process.env.PROOFLEDGER_DB ?? `${process.cwd()}/.proofledger/proofledger.db`;
}

function text(data: unknown) {
  return { content: [{ type: 'text' as const, text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] };
}

const server = new McpServer({ name: 'proofledger', version: '0.1.0' });

server.registerTool(
  'proofledger_task_start',
  {
    title: 'Start a ProofLedger task',
    description: 'Start an evidence ledger task for a coding agent.',
    inputSchema: {
      goal: z.string(),
      agent: z.string().optional(),
      repoPath: z.string().optional(),
      acceptance: z.array(z.string()).optional(),
      db: z.string().optional(),
    },
  },
  async ({ goal, agent, repoPath, acceptance, db }) => {
    const ledger = ProofLedger.open(dbPath(db));
    const task = ledger.startTask({ goal, agent, repoPath, acceptance });
    ledger.close();
    return text(task);
  }
);

server.registerTool(
  'proofledger_evidence_add',
  {
    title: 'Add evidence',
    description: 'Attach command output, test result, diff, URL, or other evidence to a task.',
    inputSchema: {
      taskId: z.string(),
      type: z.string(),
      summary: z.string(),
      data: z.unknown().optional(),
      db: z.string().optional(),
    },
  },
  async ({ taskId, type, summary, data, db }) => {
    const ledger = ProofLedger.open(dbPath(db));
    const evidence = ledger.addEvidence({ taskId, type: type as EvidenceType, summary, data });
    ledger.close();
    return text(evidence);
  }
);

server.registerTool(
  'proofledger_claim_add',
  {
    title: 'Add claim',
    description: 'Record a completion claim that must later be linked to evidence.',
    inputSchema: { taskId: z.string(), text: z.string(), db: z.string().optional() },
  },
  async ({ taskId, text: claimText, db }) => {
    const ledger = ProofLedger.open(dbPath(db));
    const claim = ledger.addClaim({ taskId, text: claimText });
    ledger.close();
    return text(claim);
  }
);

server.registerTool(
  'proofledger_claim_link',
  {
    title: 'Link claim to evidence',
    description: 'Mark a claim as supported by a specific evidence record.',
    inputSchema: { claimId: z.string(), evidenceId: z.string(), db: z.string().optional() },
  },
  async ({ claimId, evidenceId, db }) => {
    const ledger = ProofLedger.open(dbPath(db));
    ledger.linkClaimEvidence({ claimId, evidenceId });
    ledger.close();
    return text({ ok: true, claimId, evidenceId });
  }
);

server.registerTool(
  'proofledger_verify',
  {
    title: 'Verify claims',
    description: 'Return verified/blocked status based on whether claims are linked to evidence.',
    inputSchema: { taskId: z.string().optional(), db: z.string().optional() },
  },
  async ({ taskId, db }) => {
    const ledger = ProofLedger.open(dbPath(db));
    const report = ledger.verify({ taskId });
    ledger.close();
    return text(report);
  }
);

server.registerTool(
  'proofledger_handoff',
  {
    title: 'Render handoff',
    description: 'Render a Markdown handoff report for the task.',
    inputSchema: { taskId: z.string().optional(), db: z.string().optional() },
  },
  async ({ taskId, db }) => {
    const ledger = ProofLedger.open(dbPath(db));
    const markdown = renderMarkdownReport(ledger.verify({ taskId }));
    ledger.close();
    return text(markdown);
  }
);

server.registerTool(
  'proofledger_status',
  {
    title: 'Status',
    description: 'Show the active ProofLedger task.',
    inputSchema: { db: z.string().optional() },
  },
  async ({ db }) => {
    const ledger = ProofLedger.open(dbPath(db));
    const status = ledger.status();
    ledger.close();
    return text(status);
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
