import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A2ABridge, BridgeFailure } from '../../dist/application/bridge.js';

/** Minimal fake A2AClient: scripted responses, records every call. */
function fakeClient(script) {
  const calls = [];
  let lastMessageId;
  return {
    calls,
    async call(method, params) {
      calls.push({ method, params });
      if (method === 'SendMessage') lastMessageId = params?.message?.messageId;
      const step = script.shift();
      if (!step) throw new Error(`unexpected call ${method}`);
      return step(method, params, { lastMessageId: () => lastMessageId });
    },
    async listTasks() {
      return script.listTasks ?? [];
    },
    async getAgents() {
      return script.agents ?? [];
    },
  };
}

const completed = (id = 't1') => ({
  ok: true,
  result: { task: { id, contextId: 'c1', status: { state: 'TASK_STATE_COMPLETED' }, artifacts: [{ parts: [{ text: 'done' }] }] } },
});

test('sendTask returns immediately on a completed task', async () => {
  const client = fakeClient([() => completed()]);
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  const summary = await bridge.sendTask({ prompt: 'hi' });
  assert.equal(summary.state, 'TASK_STATE_COMPLETED');
  assert.equal(summary.artifact, 'done');
  assert.equal(client.calls.length, 1);
});

test('sendTask returns on input-required without polling further', async () => {
  const client = fakeClient([
    () => ({ ok: true, result: { task: { id: 't2', status: { state: 'input-required', message: { parts: [{ kind: 'text', text: '需要登录' }] } } } } }),
  ]);
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  const summary = await bridge.sendTask({ prompt: 'hi' });
  assert.equal(summary.state, 'input-required');
  assert.equal(summary.text, '需要登录');
  assert.equal(client.calls.length, 1, 'must not poll a waiting task');
});

test('a TIMEOUT on send is recovered by messageId', async () => {
  let messageId;
  const client = fakeClient([
    (_method, params) => {
      messageId = params.message.messageId;
      return { ok: false, error: { code: 'TIMEOUT', message: 'no response' } };
    },
    () => completed('recovered-1'),
  ]);
  client.listTasks = async () => [{ id: 'recovered-1', history: [{ messageId }] }];
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  const summary = await bridge.sendTask({ prompt: 'hi', waitSeconds: 1 });
  assert.equal(summary.recoveredAfterTimeout, true);
  assert.equal(summary.taskId, 'recovered-1');
  assert.equal(summary.state, 'TASK_STATE_COMPLETED');
});

test('a TIMEOUT that cannot be recovered surfaces messageId for manual tracing', async () => {
  const client = fakeClient([() => ({ ok: false, error: { code: 'TIMEOUT', message: 'no response' } })]);
  client.listTasks = async () => [];
  const bridge = new A2ABridge(client, { deadlineMs: 500, pollMs: 1, sleep: async () => {} });
  await assert.rejects(
    () => bridge.sendTask({ prompt: 'hi', waitSeconds: 1 }),
    (err) => {
      assert.ok(err instanceof BridgeFailure);
      assert.equal(err.bridgeError.code, 'TIMEOUT');
      assert.match(err.bridgeError.message, /messageId=/);
      return true;
    },
  );
});

test('polling continues until terminal', async () => {
  const client = fakeClient([
    () => ({ ok: true, result: { task: { id: 't3', status: { state: 'working' } } } }),
    () => ({ ok: true, result: { task: { id: 't3', status: { state: 'working' } } } }),
    () => completed('t3'),
  ]);
  const bridge = new A2ABridge(client, { deadlineMs: 5000, pollMs: 1, sleep: async () => {} });
  const summary = await bridge.sendTask({ prompt: 'hi' });
  assert.equal(summary.state, 'TASK_STATE_COMPLETED');
  assert.equal(client.calls.length, 3);
});

test('polling stops at the deadline and reports timedOut', async () => {
  let clock = 0;
  const client = fakeClient([
    () => ({ ok: true, result: { task: { id: 't4', status: { state: 'working' } } } }),
    () => ({ ok: true, result: { task: { id: 't4', status: { state: 'working' } } } }),
  ]);
  const bridge = new A2ABridge(client, {
    deadlineMs: 10,
    pollMs: 1,
    sleep: async () => {
      clock += 100;
    },
    now: () => clock,
  });
  const summary = await bridge.sendTask({ prompt: 'hi', waitSeconds: 0.05 });
  assert.equal(summary.timedOut, true);
  assert.equal(summary.state, 'working');
});

test('RPC errors are surfaced as BridgeFailure with the server code', async () => {
  const client = fakeClient([() => ({ ok: false, error: { code: 'RPC', message: 'Task not found', rpcCode: -32001 } })]);
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  await assert.rejects(
    () => bridge.pollTask('nope'),
    (err) => err instanceof BridgeFailure && err.bridgeError.rpcCode === -32001,
  );
});

test('answer sends a text part for tool approval and carries taskId/contextId', async () => {
  const client = fakeClient([
    () => ({ ok: true, result: { task: { id: 't5', contextId: 'ctx-5', status: { state: 'input-required' } } } }),
    () => ({ ok: true, result: { task: { id: 't5', status: { state: 'TASK_STATE_COMPLETED' } } } }),
  ]);
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  await bridge.answer({ taskId: 't5', optionId: 'allow_always' });
  const send = client.calls[1];
  assert.equal(send.method, 'SendMessage');
  assert.equal(send.params.message.taskId, 't5');
  assert.equal(send.params.message.contextId, 'ctx-5');
  assert.deepEqual(send.params.message.parts, [{ kind: 'text', text: 'allow_always' }]);
});

test('answer sends a data part when refusing a login card', async () => {
  const client = fakeClient([
    () => ({ ok: true, result: { task: { id: 't6', contextId: 'ctx-6', status: { state: 'input-required' } } } }),
    () => ({ ok: true, result: { task: { id: 't6', status: { state: 'canceled' } } } }),
  ]);
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  const summary = await bridge.answer({ taskId: 't6', approved: false, approvalId: 'apr_9' });
  assert.equal(summary.state, 'canceled');
  assert.deepEqual(client.calls[1].params.message.parts, [
    { kind: 'data', data: { approvalId: 'apr_9', approved: false } },
  ]);
});

test('listAgents normalizes cards and skill names', async () => {
  const client = fakeClient([]);
  client.getAgents = async () => [
    { name: 'a', description: 'd', version: '1.0.0', url: 'http://x/', skills: [{ name: 's1' }, { id: 's2' }, {}] },
  ];
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  const view = await bridge.listAgents();
  assert.equal(view.count, 1);
  assert.deepEqual(view.agents[0].skills, ['s1', 's2']);
});

test('listAgents fails clearly when discovery is unreachable', async () => {
  const client = fakeClient([]);
  client.getAgents = async () => undefined;
  const bridge = new A2ABridge(client, { deadlineMs: 1000, pollMs: 1, sleep: async () => {} });
  await assert.rejects(() => bridge.listAgents(), /GET \/agents/);
});