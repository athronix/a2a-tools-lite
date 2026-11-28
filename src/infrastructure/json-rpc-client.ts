/**
 * JSON-RPC transport over `node:http` / `node:https`.
 *
 * Why not `fetch`: A2A's `SendMessage` answers only when the task settles, and
 * Node's built-in fetch (undici) aborts at `headersTimeout = 300s`. A real task
 * failed with "fetch failed" at exactly 5m06s. `http.request` has no such default
 * and lets us choose: a socket timeout of 0 means "a long task is not a broken
 * connection".
 */
import http from 'node:http';
import https from 'node:https';
import type { A2AClient, RpcOutcome } from '../domain/ports.js';
import { error } from '../domain/ports.js';
import type { A2ATask } from '../domain/task.js';
import { normalizeUrl } from './config.js';

export interface JsonRpcClientOptions {
  serviceUrl: string;
  token: string;
}

interface RawResponse {
  status: number;
  body: string;
}

export class JsonRpcClient implements A2AClient {
  private readonly base: URL;
  private readonly token: string;
  private seq = 0;

  constructor(options: JsonRpcClientOptions) {
    this.base = new URL(normalizeUrl(options.serviceUrl));
    this.token = options.token;
  }

  /** Exposed for diagnostics/tests. */
  get endpoint(): string {
    return this.base.toString();
  }

  async call(method: string, params: unknown, timeoutMs: number): Promise<RpcOutcome> {
    this.seq += 1;
    const payload = JSON.stringify({ jsonrpc: '2.0', id: this.seq, method, params });
    const response = await this.request('POST', '', payload, timeoutMs);
    if (!response) return { ok: false, error: error('TRANSPORT', 'no response') };
    if (response.status === 401) {
      return { ok: false, error: error('UNAUTHORIZED', '服务端 401：token 与服务不匹配（用 workbuddy-a2a token 核对）') };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(response.body);
    } catch {
      return { ok: false, error: error('RPC', `非 JSON 响应（HTTP ${response.status}）：${response.body.slice(0, 200)}`) };
    }

    const envelope = parsed as { result?: unknown; error?: { code?: number; message?: string } };
    if (envelope?.error) {
      return {
        ok: false,
        error: error('RPC', envelope.error.message ?? 'rpc error', envelope.error.code),
      };
    }
    return { ok: true, result: envelope?.result };
  }

  async listTasks(): Promise<A2ATask[] | undefined> {
    const response = await this.request('GET', 'a2a/tasks', undefined, 15_000);
    if (!response || response.status >= 400) return undefined;
    try {
      const parsed = JSON.parse(response.body) as A2ATask[] | { tasks?: A2ATask[] };
      return Array.isArray(parsed) ? parsed : parsed?.tasks;
    } catch {
      return undefined;
    }
  }

  async getAgents(): Promise<unknown[] | undefined> {
    const response = await this.request('GET', 'agents', undefined, 15_000);
    if (!response || response.status >= 400) return undefined;
    try {
      const parsed = JSON.parse(response.body) as unknown;
      if (Array.isArray(parsed)) return parsed;
      const cards = (parsed as { agents?: unknown[] })?.agents;
      return Array.isArray(cards) ? cards : undefined;
    } catch {
      return undefined;
    }
  }

  private request(method: 'GET' | 'POST', suffix: string, body: string | undefined, timeoutMs: number): Promise<RawResponse | undefined> {
    const url = new URL(suffix, this.base);
    const transport = url.protocol === 'https:' ? https : http;
    const headers: Record<string, string> = {};
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(Buffer.byteLength(body));
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (value: RawResponse | undefined): void => {
        if (settled) return;
        settled = true;
        resolve(value);
      };

      const request = transport.request(
        {
          hostname: url.hostname,
          port: url.port || (url.protocol === 'https:' ? 443 : 80),
          path: `${url.pathname}${url.search}`,
          method,
          headers,
          timeout: 0,
        },
        (response) => {
          let data = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => (data += chunk));
          response.on('end', () => done({ status: response.statusCode ?? 0, body: data }));
        },
      );

      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              request.destroy();
              done(undefined);
            }, timeoutMs)
          : undefined;

      const finish = (value: RawResponse | undefined): void => {
        if (timer) clearTimeout(timer);
        done(value);
      };

      request.on('error', () => finish(undefined));
      request.on('timeout', () => {
        request.destroy();
        finish(undefined);
      });
      if (body !== undefined) request.write(body);
      request.end();
    });
  }
}