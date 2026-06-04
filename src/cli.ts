#!/usr/bin/env node
import { Command } from 'commander';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ProofLedger } from './ledger.js';
import { renderMarkdownReport } from './report.js';
import type { EvidenceType } from './models.js';

function defaultDbPath(cwd = process.cwd()): string {
  return join(cwd, '.proofledger', 'proofledger.db');
}

function openLedger(opts: { db?: string }): ProofLedger {
  return ProofLedger.open(resolve(opts.db ?? defaultDbPath()));
}

function parseJsonOption(value?: string): unknown {
  if (!value) return {};
  return JSON.parse(value) as unknown;
}

const program = new Command();
program.name('proofledger').description('Evidence ledger and verification gate for coding agents').version('0.1.0');
program.option('--db <path>', 'Path to the ProofLedger SQLite database');

program
  .command('init')
  .description('Initialize .proofledger in the current repository')
  .action(() => {
    const dbPath = defaultDbPath();
    const ledger = ProofLedger.open(dbPath);
    ledger.close();
    console.log(`Initialized ProofLedger at ${dbPath}`);
  });

const task = program.command('task').description('Manage tasks');
task
  .command('start')
  .argument('<goal>', 'Task goal')
  .option('--agent <agent>', 'Agent name, e.g. claude-code, codex, hermes')
  .option('--repo <path>', 'Repository path', process.cwd())
  .option('--acceptance <items...>', 'Acceptance criteria')
  .action((goal: string, options: { agent?: string; repo: string; acceptance?: string[] }) => {
    const ledger = openLedger(program.opts());
    const created = ledger.startTask({ goal, agent: options.agent, repoPath: resolve(options.repo), acceptance: options.acceptance });
    ledger.close();
    console.log(JSON.stringify(created, null, 2));
  });

const evidence = program.command('evidence').description('Manage evidence');
evidence
  .command('add')
  .requiredOption('--type <type>', 'Evidence type')
  .requiredOption('--summary <summary>', 'Human-readable summary')
  .option('--task <taskId>', 'Task id; defaults to active task')
  .option('--data <json>', 'JSON payload for the evidence')
  .action((options: { type: EvidenceType; summary: string; task?: string; data?: string }) => {
    const ledger = openLedger(program.opts());
    const activeTask = options.task ? ledger.getTask(options.task) : ledger.status().activeTask;
    if (!activeTask) throw new Error('No task selected. Pass --task or run proofledger task start.');
    const created = ledger.addEvidence({ taskId: activeTask.id, type: options.type, summary: options.summary, data: parseJsonOption(options.data) });
    ledger.close();
    console.log(JSON.stringify(created, null, 2));
  });

const claim = program.command('claim').description('Manage claims');
claim
  .command('add')
  .argument('<text>', 'Claim text')
  .option('--task <taskId>', 'Task id; defaults to active task')
  .action((text: string, options: { task?: string }) => {
    const ledger = openLedger(program.opts());
    const activeTask = options.task ? ledger.getTask(options.task) : ledger.status().activeTask;
    if (!activeTask) throw new Error('No task selected. Pass --task or run proofledger task start.');
    const created = ledger.addClaim({ taskId: activeTask.id, text });
    ledger.close();
    console.log(JSON.stringify(created, null, 2));
  });

claim
  .command('link')
  .requiredOption('--claim <claimId>', 'Claim id')
  .requiredOption('--evidence <evidenceId>', 'Evidence id')
  .action((options: { claim: string; evidence: string }) => {
    const ledger = openLedger(program.opts());
    ledger.linkClaimEvidence({ claimId: options.claim, evidenceId: options.evidence });
    ledger.close();
    console.log('Linked claim to evidence.');
  });

program
  .command('suggest-gates')
  .description('Suggest default verification gates')
  .option('--task <taskId>', 'Task id; defaults to active task')
  .option('--file <file...>', 'Repository files to consider')
  .action((options: { task?: string; file?: string[] }) => {
    const ledger = openLedger(program.opts());
    const gates = ledger.suggestGates({ taskId: options.task, files: options.file });
    ledger.close();
    console.log(JSON.stringify(gates, null, 2));
  });

program
  .command('verify')
  .description('Verify that all claims have evidence')
  .option('--task <taskId>', 'Task id; defaults to active task')
  .action((options: { task?: string }) => {
    const ledger = openLedger(program.opts());
    const report = ledger.verify({ taskId: options.task });
    ledger.close();
    console.log(JSON.stringify(report, null, 2));
    if (report.status !== 'verified') process.exitCode = 2;
  });

program
  .command('handoff')
  .description('Write a Markdown handoff report')
  .option('--task <taskId>', 'Task id; defaults to active task')
  .option('--out <path>', 'Output path', 'PROOFLEDGER.md')
  .action((options: { task?: string; out: string }) => {
    const ledger = openLedger(program.opts());
    const report = ledger.verify({ taskId: options.task });
    const markdown = renderMarkdownReport(report);
    const output = resolve(options.out);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, markdown);
    ledger.close();
    console.log(`Wrote ${output}`);
    if (report.status !== 'verified') process.exitCode = 2;
  });

program
  .command('status')
  .description('Show active task status')
  .action(() => {
    const ledger = openLedger(program.opts());
    console.log(JSON.stringify(ledger.status(), null, 2));
    ledger.close();
  });

program.parseAsync().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

export { defaultDbPath };
