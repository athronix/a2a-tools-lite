/**
 * Ports: what the application layer needs from the outside world.
 *
 * Declared here (domain side) so `application/` never imports `infrastructure/`.
 */
import type { A2ATask } from './task.js';

export interface BridgeError {
  /** `UNAUTHORIZED` | `TIMEOUT` | `TRANSPORT` | `RPC` | `UNKNOWN` */
  code: string;
  message: string;
  /** Server-side JSON-RPC code when the failure came back as a protocol error. */
  rpcCode?: number;
}

export type RpcOutcome = { ok: true; result: unknown } | { ok: false; error: BridgeError };

/** JSON-RPC client for one A2A endpoint. */
export interface A2AClient {
  /**
   * @param timeoutMs 0 means "wait indefinitely" — `SendMessage` is synchronous
   *   and a real task can legitimately take minutes.
   */
  call(method: string, params: unknown, timeoutMs: number): Promise<RpcOutcome>;
  /** `GET /a2a/tasks` — used to recover a task whose send response was lost. */
  listTasks(): Promise<A2ATask[] | undefined>;
  /** `GET /agents` — discovery; the A2A service returns an array of cards. */
  getAgents(): Promise<unknown[] | undefined>;
}

export const error = (code: string, message: string, rpcCode?: number): BridgeError => ({
  code,
  message,
  ...(rpcCode === undefined ? {} : { rpcCode }),
});