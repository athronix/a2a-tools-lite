/**
 * MCP protocol adapter: newline-delimited JSON-RPC 2.0 over stdio.
 *
 * Deliberately SDK-free (no dependency to keep the bridge a single file that can
 * be pointed at from `mcp.json`). Only three methods matter in practice:
 * `initialize`, `tools/list`, `tools/call`; everything else is a notification.
 */
import { BridgeFailure, type A2ABridge } from '../application/bridge.js';
import { TOOLS, type ToolName } from './tools.js';

export const SERVER_INFO = { name: 'a2a-tools-lite', version: '2.0.0' } as const;
export const PROTOCOL_VERSION = '2025-06-18';

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface McpServer {
  /** Feed one line; returns the response JSON (or undefined for notifications). */
  handleLine(line: string): Promise<string | undefined>;
}

const textResult = (payload: unknown, isError = false): { content: Array<{ type: 'text'; text: string }>; isError?: boolean } => ({
  content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2) }],
  ...(isError ? { isError: true } : {}),
});

export function createMcpServer(bridge: A2ABridge): McpServer {
  return {
    async handleLine(line: string): Promise<string | undefined> {
      const trimmed = line.trim();
      if (!trimmed) return undefined;

      let message: { id?: string | number; method?: string; params?: Record<string, unknown> };
      try {
        message = JSON.parse(trimmed);
      } catch {
        return undefined;
      }

      const { id, method, params } = message;
      if (id === undefined || !method) return undefined; // notification: nothing to answer

      const respond = (body: Omit<JsonRpcResponse, 'jsonrpc' | 'id'>): string =>
        JSON.stringify({ jsonrpc: '2.0', id, ...body } satisfies JsonRpcResponse);

      if (method === 'initialize') {
        return respond({
          result: {
            protocolVersion: (params?.protocolVersion as string) || PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        });
      }

      if (method === 'tools/list') return respond({ result: { tools: TOOLS } });
      if (method === 'ping') return respond({ result: {} });

      if (method === 'tools/call') {
        const name = params?.name as ToolName | undefined;
        const args = (params?.arguments ?? {}) as Record<string, unknown>;
        try {
          return respond({ result: await dispatchTool(bridge, name, args) });
        } catch (failure) {
          const payload =
            failure instanceof BridgeFailure
              ? { error: failure.bridgeError }
              : { error: { code: 'INTERNAL', message: String((failure as Error)?.message ?? failure) } };
          return respond({ result: textResult(payload, true) });
        }
      }

      return respond({ error: { code: -32601, message: `Method not found: ${method}` } });
    },
  };
}

/** Tool dispatch kept separate so the protocol adapter stays dumb. */
export async function dispatchTool(
  bridge: A2ABridge,
  name: ToolName | undefined,
  args: Record<string, unknown>,
): Promise<ReturnType<typeof textResult>> {
  switch (name) {
    case 'a2a_agents':
      return textResult(await bridge.listAgents());
    case 'a2a_send': {
      const prompt = typeof args.prompt === 'string' ? args.prompt : '';
      if (!prompt.trim()) throw new BridgeFailure({ code: 'INVALID_ARGUMENT', message: 'prompt 不能为空' });
      return textResult(
        await bridge.sendTask({
          prompt,
          ...(typeof args.contextId === 'string' ? { contextId: args.contextId } : {}),
          ...(typeof args.waitSeconds === 'number' ? { waitSeconds: args.waitSeconds } : {}),
        }),
      );
    }
    case 'a2a_task': {
      const taskId = typeof args.taskId === 'string' ? args.taskId : '';
      if (!taskId) throw new BridgeFailure({ code: 'INVALID_ARGUMENT', message: 'taskId 必填' });
      return textResult(await bridge.pollTask(taskId));
    }
    case 'a2a_answer': {
      const taskId = typeof args.taskId === 'string' ? args.taskId : '';
      if (!taskId) throw new BridgeFailure({ code: 'INVALID_ARGUMENT', message: 'taskId 必填' });
      return textResult(
        await bridge.answer({
          taskId,
          ...(typeof args.optionId === 'string' ? { optionId: args.optionId } : {}),
          ...(typeof args.approved === 'boolean' ? { approved: args.approved } : {}),
          ...(typeof args.approvalId === 'string' ? { approvalId: args.approvalId } : {}),
        }),
      );
    }
    case 'a2a_cancel': {
      const taskId = typeof args.taskId === 'string' ? args.taskId : '';
      if (!taskId) throw new BridgeFailure({ code: 'INVALID_ARGUMENT', message: 'taskId 必填' });
      return textResult(await bridge.cancel(taskId));
    }
    default:
      return textResult({ error: { code: 'UNKNOWN_TOOL', message: `未知工具: ${String(name)}` } }, true);
  }
}