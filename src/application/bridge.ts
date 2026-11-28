/**
 * Application layer: the five use cases behind the MCP tools.
 *
 * Depends only on domain types and the `A2AClient` port, so every branch here is
 * testable with a fake client — no HTTP, no timers in real time (sleep injected).
 */
import type { A2AClient, BridgeError } from '../domain/ports.js';
import { error } from '../domain/ports.js';
import { isTerminal, isWaiting, summarizeTask, type A2ATask, type TaskSummary } from '../domain/task.js';

export class BridgeFailure extends Error {
  readonly bridgeError: BridgeError;

  constructor(bridgeError: BridgeError) {
    super(bridgeError.message);
    this.name = 'BridgeFailure';
    this.bridgeError = bridgeError;
  }
}

export interface BridgeOptions {
  deadlineMs: number;
  pollMs: number;
  /** Injected so tests do not wait in real time. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface AgentView {
  name?: string;
  description?: string;
  version?: string;
  url?: string;
  skills: string[];
}

export interface AgentsView {
  count: number;
  agents: AgentView[];
}

export interface SendTaskInput {
  prompt: string;
  contextId?: string;
  waitSeconds?: number;
}

export interface AnswerInput {
  taskId: string;
  optionId?: string;
  approved?: boolean;
  approvalId?: string;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class A2ABridge {
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(
    private readonly client: A2AClient,
    private readonly options: BridgeOptions,
  ) {
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? Date.now;
  }

  async listAgents(): Promise<AgentsView> {
    const cards = await this.client.getAgents();
    if (!cards) throw new BridgeFailure(error('TRANSPORT', 'GET /agents 不可达或返回非数组'));
    const agents = cards.map((raw) => {
      const card = (raw ?? {}) as Record<string, unknown>;
      const skills = Array.isArray(card.skills) ? (card.skills as Array<Record<string, unknown>>) : [];
      return {
        name: typeof card.name === 'string' ? card.name : undefined,
        description: typeof card.description === 'string' ? card.description : undefined,
        version: typeof card.version === 'string' ? card.version : undefined,
        url: typeof card.url === 'string' ? card.url : undefined,
        skills: skills
          .map((skill) => (typeof skill.name === 'string' ? skill.name : typeof skill.id === 'string' ? skill.id : undefined))
          .filter((name): name is string => Boolean(name)),
      };
    });
    return { count: agents.length, agents };
  }

  async sendTask(input: SendTaskInput): Promise<TaskSummary> {
    // Fractional seconds allowed: callers may want a short probe before polling.
    const waitSeconds = input.waitSeconds ?? Math.round(this.options.deadlineMs / 1000);
    const waitMs = Math.max(100, waitSeconds * 1000);
    const messageId = `mcp-${Math.random().toString(36).slice(2, 14)}`;
    const message: Record<string, unknown> = {
      messageId,
      role: 'ROLE_USER',
      parts: [{ kind: 'text', text: input.prompt }],
    };
    if (input.contextId) message.contextId = input.contextId;

    const outcome = await this.client.call('SendMessage', { message }, waitMs + 15_000);
    if (!outcome.ok) {
      // A queued/slow session can blow the wait budget while the task keeps
      // running. Recover it by messageId instead of reporting a failure.
      if (outcome.error.code === 'TIMEOUT') {
        const recovered = await this.findByMessageId(messageId);
        if (recovered?.id) {
          const settled = await this.waitFor(recovered.id, Math.max(60_000, waitMs));
          return { ...settled, recoveredAfterTimeout: true };
        }
        throw new BridgeFailure(error('TIMEOUT', `等待超时且未能按 messageId 找回任务（messageId=${messageId}）`));
      }
      throw new BridgeFailure(outcome.error);
    }

    const task = this.taskOf(outcome.result);
    const summary = summarizeTask(task);
    if (!task.id) throw new BridgeFailure(error('RPC', 'SendMessage 未返回 task.id'));
    if (isTerminal(summary.state) || isWaiting(summary.state)) return summary;
    return this.waitFor(task.id, waitMs);
  }

  async pollTask(taskId: string): Promise<TaskSummary> {
    const outcome = await this.client.call('GetTask', { id: taskId }, 30_000);
    if (!outcome.ok) throw new BridgeFailure(outcome.error);
    return summarizeTask(this.taskOf(outcome.result));
  }

  async answer(input: AnswerInput): Promise<TaskSummary> {
    const current = await this.client.call('GetTask', { id: input.taskId }, 30_000);
    if (!current.ok) throw new BridgeFailure(current.error);
    const task = this.taskOf(current.result);

    const parts =
      typeof input.optionId === 'string' && input.optionId
        ? [{ kind: 'text', text: input.optionId }]
        : [{ kind: 'data', data: { approvalId: input.approvalId ?? '', approved: input.approved === true } }];

    const message: Record<string, unknown> = {
      messageId: `mcp-ans-${Math.random().toString(36).slice(2, 10)}`,
      role: 'ROLE_USER',
      taskId: input.taskId,
      parts,
    };
    if (task.contextId) message.contextId = task.contextId;

    const outcome = await this.client.call('SendMessage', { message }, 120_000);
    if (!outcome.ok) throw new BridgeFailure(outcome.error);
    const summary = summarizeTask(this.taskOf(outcome.result));
    if (isTerminal(summary.state) || isWaiting(summary.state)) return summary;
    return this.waitFor(input.taskId, this.options.deadlineMs);
  }

  async cancel(taskId: string): Promise<TaskSummary> {
    const outcome = await this.client.call('CancelTask', { id: taskId }, 30_000);
    if (!outcome.ok) throw new BridgeFailure(outcome.error);
    return summarizeTask(this.taskOf(outcome.result));
  }

  /** Poll until terminal/waiting, or the deadline. */
  private async waitFor(taskId: string, budgetMs: number): Promise<TaskSummary> {
    const until = this.now() + budgetMs;
    let last: TaskSummary | undefined;
    for (;;) {
      const outcome = await this.client.call('GetTask', { id: taskId }, 30_000);
      if (!outcome.ok) throw new BridgeFailure(outcome.error);
      last = summarizeTask(this.taskOf(outcome.result));
      if (isTerminal(last.state) || isWaiting(last.state)) return last;
      if (this.now() >= until) return { ...last, timedOut: true };
      await this.sleep(this.options.pollMs);
      // Re-check after sleeping: waiting the full interval and *then* firing one
      // more request would overshoot the caller's budget by a poll cycle.
      if (this.now() >= until) return { ...last, timedOut: true };
    }
  }

  private async findByMessageId(messageId: string): Promise<A2ATask | undefined> {
    const tasks = await this.client.listTasks();
    if (!tasks) return undefined;
    return tasks.find((task) => (task.history ?? []).some((message) => message?.messageId === messageId));
  }

  private taskOf(result: unknown): A2ATask {
    const envelope = (result ?? {}) as { task?: A2ATask } & A2ATask;
    return envelope.task ?? envelope;
  }
}