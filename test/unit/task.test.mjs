import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTerminal, isWaiting, summarizeTask, textParts, artifactText, dataPart } from '../../dist/domain/task.js';

test('v1 parts have no kind — text must still be read', () => {
  const task = {
    id: 't1',
    status: { state: 'TASK_STATE_COMPLETED', message: { parts: [{ text: 'hello' }] } },
    artifacts: [{ parts: [{ text: 'artifact body' }] }],
  };
  const summary = summarizeTask(task);
  assert.equal(summary.text, 'hello');
  assert.equal(summary.artifact, 'artifact body');
  assert.equal(summary.taskId, 't1');
  assert.equal(summary.state, 'TASK_STATE_COMPLETED');
});

test('v0.3 parts with kind:text and kind:data are both supported', () => {
  const task = {
    id: 't2',
    status: {
      state: 'input-required',
      message: {
        parts: [
          { kind: 'text', text: '需要登录' },
          { kind: 'data', data: { type: 'approval-request', approvalId: 'apr_1', preview: { authUrl: 'https://x/login' }, expiresAtMs: 1_800_000_000_000 } },
        ],
      },
    },
  };
  const summary = summarizeTask(task);
  assert.equal(summary.state, 'input-required');
  assert.equal(summary.text, '需要登录');
  assert.ok(summary.needsLogin);
  assert.equal(summary.needsLogin.approvalId, 'apr_1');
  assert.equal(summary.needsLogin.authUrl, 'https://x/login');
  assert.match(summary.needsLogin.expiresAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('tool-approval data part becomes needsToolApproval with options', () => {
  const task = {
    id: 't3',
    status: {
      state: 'TASK_STATE_INPUT_REQUIRED',
      message: {
        parts: [
          {
            kind: 'data',
            data: {
              toolName: 'PowerShell',
              toolCallId: 'call_1',
              input: { command: 'Get-ChildItem' },
              options: [
                { optionId: 'allow', kind: 'allow_once', name: '允许一次' },
                { optionId: 'allow_always', kind: 'allow_always', name: '本会话始终允许' },
              ],
            },
          },
        ],
      },
    },
  };
  const summary = summarizeTask(task);
  assert.ok(summary.needsToolApproval);
  assert.equal(summary.needsToolApproval.toolName, 'PowerShell');
  assert.equal(summary.needsToolApproval.command, 'Get-ChildItem');
  assert.deepEqual(
    summary.needsToolApproval.options.map((o) => o.optionId),
    ['allow', 'allow_always'],
  );
  assert.equal(summary.needsLogin, undefined);
});

test('a plain question stays input-required but exposes no approval payload', () => {
  const task = {
    id: 't4',
    status: { state: 'input-required', message: { parts: [{ kind: 'text', text: '要清理哪个目录？' }] } },
  };
  const summary = summarizeTask(task);
  assert.equal(summary.needsLogin, undefined);
  assert.equal(summary.needsToolApproval, undefined);
  assert.equal(summary.text, '要清理哪个目录？');
});

test('text and artifact are truncated independently', () => {
  const long = 'x'.repeat(50);
  const task = {
    status: { message: { parts: [{ text: long }] } },
    artifacts: [{ parts: [{ text: long }] }],
  };
  const summary = summarizeTask(task, { maxText: 10, maxArtifact: 5 });
  assert.equal(summary.text.length, 10);
  assert.equal(summary.artifact.length, 5);
});

test('empty parts are ignored', () => {
  const task = { status: { message: { parts: [{ text: '' }, {}, { data: { a: 1 } }] } } };
  assert.equal(textParts(task).length, 0);
  assert.equal(artifactText(task), '');
  assert.deepEqual(dataPart(task), { a: 1 });
});

test('terminal and waiting sets accept both v1 and v0.3 spellings', () => {
  for (const state of ['TASK_STATE_COMPLETED', 'completed', 'TASK_STATE_FAILED', 'canceled']) {
    assert.equal(isTerminal(state), true, state);
  }
  for (const state of ['TASK_STATE_INPUT_REQUIRED', 'input-required', 'auth-required']) {
    assert.equal(isWaiting(state), true, state);
  }
  assert.equal(isTerminal('TASK_STATE_WORKING'), false);
  assert.equal(isWaiting('working'), false);
  assert.equal(isTerminal(undefined), false);
});