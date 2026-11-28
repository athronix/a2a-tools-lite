import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMcpServer, SERVER_INFO } from '../../dist/interface/mcp-server.js';
import { TOOLS } from '../../dist/interface/tools.js';

function stubBridge(overrides = {}) {
  return {
    async listAgents() {
      return { count: 1, agents: [{ name: 'remote', skills: ['x'] }] };
    },
    async sendTask() {
      return { taskId: 't1', state: 'TASK_STATE_COMPLETED', text: '', artifact: 'ok' };
    },
    async pollTask() {
      return { taskId: 't1', state: 'working', text: '', artifact: '' };
    },
    async answer() {
      return { taskId: 't1', state: 'canceled', text: '', artifact: '' };
    },
    async cancel() {
      return { taskId: 't1', state: 'canceled', text: '', artifact: '' };
    },
    ...overrides,
  };
}

const decode = (line) => JSON.parse(line);

test('initialize echoes the protocol version and advertises tools', async () => {
  const server = createMcpServer(stubBridge());
  const reply = decode(
    await server.handleLine(
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }),
    ),
  );
  assert.equal(reply.id, 1);
  assert.equal(reply.result.protocolVersion, '2025-06-18');
  assert.deepEqual(reply.result.capabilities, { tools: {} });
  assert.equal(reply.result.serverInfo.name, SERVER_INFO.name);
});

test('notifications produce no response', async () => {
  const server = createMcpServer(stubBridge());
  assert.equal(
    await server.handleLine(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })),
    undefined,
  );
  assert.equal(await server.handleLine('   '), undefined);
  assert.equal(await server.handleLine('not json'), undefined);
});

test('tools/list returns the five tools with schemas', async () => {
  const server = createMcpServer(stubBridge());
  const reply = decode(await server.handleLine(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })));
  assert.equal(reply.result.tools.length, 5);
  assert.deepEqual(
    reply.result.tools.map((tool) => tool.name),
    TOOLS.map((tool) => tool.name),
  );
  for (const tool of reply.result.tools) assert.equal(tool.inputSchema.type, 'object');
});

test('tools/call dispatches to the bridge and renders text content', async () => {
  const server = createMcpServer(stubBridge());
  const reply = decode(
    await server.handleLine(
      JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'a2a_send', arguments: { prompt: 'hi' } } }),
    ),
  );
  assert.equal(reply.result.isError, undefined);
  const payload = JSON.parse(reply.result.content[0].text);
  assert.equal(payload.state, 'TASK_STATE_COMPLETED');
  assert.equal(payload.artifact, 'ok');
});

test('a bridge failure becomes an isError result, not a protocol error', async () => {
  const server = createMcpServer(
    stubBridge({
      async sendTask() {
        const { BridgeFailure } = await import('../../dist/application/bridge.js');
        throw new BridgeFailure({ code: 'UNAUTHORIZED', message: 'token 不匹配' });
      },
    }),
  );
  const reply = decode(
    await server.handleLine(
      JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'a2a_send', arguments: { prompt: 'x' } } }),
    ),
  );
  assert.equal(reply.result.isError, true);
  assert.equal(JSON.parse(reply.result.content[0].text).error.code, 'UNAUTHORIZED');
});

test('missing required arguments are rejected before touching the bridge', async () => {
  const server = createMcpServer(stubBridge());
  const reply = decode(
    await server.handleLine(
      JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'a2a_send', arguments: {} } }),
    ),
  );
  assert.equal(reply.result.isError, true);
  assert.equal(JSON.parse(reply.result.content[0].text).error.code, 'INVALID_ARGUMENT');
});

test('unknown tool and unknown method report predictable errors', async () => {
  const server = createMcpServer(stubBridge());
  const unknownTool = decode(
    await server.handleLine(
      JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope', arguments: {} } }),
    ),
  );
  assert.equal(JSON.parse(unknownTool.result.content[0].text).error.code, 'UNKNOWN_TOOL');

  const unknownMethod = decode(await server.handleLine(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'x/y' })));
  assert.equal(unknownMethod.error.code, -32601);
});