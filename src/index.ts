#!/usr/bin/env node
/**
 * Entry point: wire config → client → bridge → MCP stdio loop.
 *
 * Kept tiny on purpose; all behaviour lives in the layers below so it can be
 * tested without spawning a process.
 */
import process from 'node:process';
import { A2ABridge } from './application/bridge.js';
import { loadConfig } from './infrastructure/config.js';
import { JsonRpcClient } from './infrastructure/json-rpc-client.js';
import { createMcpServer } from './interface/mcp-server.js';

const config = loadConfig();
const client = new JsonRpcClient({ serviceUrl: config.serviceUrl, token: config.token });
const bridge = new A2ABridge(client, { deadlineMs: config.deadlineMs, pollMs: config.pollMs });
const server = createMcpServer(bridge);

if (process.env.A2A_BRIDGE_DEBUG === '1') {
  process.stderr.write(
    `[a2a-tools-lite] endpoint=${config.serviceUrl} token=${config.token ? 'set' : 'none'} deadline=${config.deadlineMs}ms\n`,
  );
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk: string) => {
  buffer += chunk;
  let index: number;
  while ((index = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, index);
    buffer = buffer.slice(index + 1);
    void server.handleLine(line).then((response) => {
      if (response !== undefined) process.stdout.write(`${response}\n`);
    });
  }
});

process.stdin.on('end', () => process.exit(0));