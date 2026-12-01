import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';

/**
 * End-to-end against a real workbuddy-a2a service.
 *
 * Skipped by default: it needs a running service and a valid bearer.
 *   A2A_E2E=1 A2A_SERVICE_URL=http://127.0.0.1:8787/ node --test test/integration/
 */
const enabled = process.env.A2A_E2E === '1';

function startBridge(env) {
  const child = spawn(process.execPath, ['dist/index.js'], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, ...env },
  });
  let buffer = '';
  const pending = new Map();
  let nextId = 1;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      const resolve = pending.get(message.id);
      if (resolve) {
        pending.delete(message.id);
        resolve(message);
      }
    }
  });
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => reject(new Error(`timeout: ${method}`)), 300_000);
      pending.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  return { child, call, stop: () => child.kill() };
}

test('bridge lists agents and runs a trivial task against the real service', { skip: !enabled }, async () => {
  const bridge = startBridge({});
  try {
    const init = await bridge.call('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    assert.equal(init.result.serverInfo.name, 'a2a-tools-lite');

    const agents = await bridge.call('tools/call', { name: 'a2a_agents', arguments: {} });
    const view = JSON.parse(agents.result.content[0].text);
    assert.ok(view.count >= 1, `expected at least one agent, got ${JSON.stringify(view)}`);
    assert.ok(view.agents[0].name, 'agent card must have a name');

    const sent = await bridge.call('tools/call', {
      name: 'a2a_send',
      arguments: { prompt: 'Reply with exactly: BRIDGE_E2E', waitSeconds: 240 },
    });
    const summary = JSON.parse(sent.result.content[0].text);
    assert.equal(summary.state, 'TASK_STATE_COMPLETED', JSON.stringify(summary));
    assert.match(summary.artifact || summary.text, /BRIDGE_E2E/);
  } finally {
    bridge.stop();
  }
});