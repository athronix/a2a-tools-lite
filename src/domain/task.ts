/**
 * Domain model: A2A task shapes and the state semantics the bridge exposes.
 *
 * Pure functions only — no I/O, no Node APIs. Everything here is unit-tested
 * without a network.
 */

/** Wire-level part. v1 (proto-JSON) has no `kind`; v0.3 adds it. */
export interface A2APart {
  kind?: string;
  text?: string;
  data?: unknown;
  metadata?: Record<string, unknown>;
}

export interface A2AMessage {
  role?: string;
  messageId?: string;
  taskId?: string;
  contextId?: string;
  parts?: A2APart[];
  metadata?: Record<string, unknown>;
}

export interface A2ATask {
  id?: string;
  contextId?: string;
  status?: { state?: string; message?: A2AMessage; timestamp?: string };
  history?: A2AMessage[];
  artifacts?: Array<{ parts?: A2APart[] }>;
}

/** States after which polling is pointless. */
const TERMINAL = new Set([
  'TASK_STATE_COMPLETED',
  'completed',
  'TASK_STATE_FAILED',
  'failed',
  'TASK_STATE_CANCELED',
  'canceled',
  'TASK_STATE_REJECTED',
  'rejected',
]);

/** States that need a human (or the caller) to answer before progress resumes. */
const WAITING = new Set([
  'TASK_STATE_INPUT_REQUIRED',
  'input-required',
  'TASK_STATE_AUTH_REQUIRED',
  'auth-required',
]);

export function isTerminal(state: string | undefined): boolean {
  return state !== undefined && TERMINAL.has(state);
}

export function isWaiting(state: string | undefined): boolean {
  return state !== undefined && WAITING.has(state);
}

/** Any part carrying text — presence of the field is what matters, not `kind`. */
export function textParts(task: A2ATask): A2APart[] {
  const fromStatus = task.status?.message?.parts ?? [];
  return fromStatus.filter((part) => typeof part?.text === 'string' && part.text.length > 0);
}

export function artifactText(task: A2ATask): string {
  return (task.artifacts ?? [])
    .flatMap((artifact) => artifact.parts ?? [])
    .filter((part) => typeof part?.text === 'string' && part.text.length > 0)
    .map((part) => part.text as string)
    .join('\n');
}

/** First data part, whichever dialect produced it. */
export function dataPart(task: A2ATask): Record<string, unknown> | undefined {
  const parts = task.status?.message?.parts ?? [];
  for (const part of parts) {
    if (part?.data && typeof part.data === 'object') return part.data as Record<string, unknown>;
  }
  return undefined;
}

export interface ToolOptionView {
  optionId?: string;
  name?: string;
  kind?: string;
}

export interface NeedsToolApprovalView {
  toolName: string;
  toolCallId?: string;
  command?: string;
  options: ToolOptionView[];
  hint: string;
}

export interface NeedsLoginView {
  approvalId?: string;
  authUrl?: string;
  expiresAt?: string;
  hint: string;
}

export interface TaskSummary {
  taskId?: string;
  contextId?: string;
  state?: string;
  text: string;
  artifact: string;
  needsLogin?: NeedsLoginView;
  needsToolApproval?: NeedsToolApprovalView;
  recoveredAfterTimeout?: boolean;
  timedOut?: boolean;
}

export interface SummarizeOptions {
  maxText?: number;
  maxArtifact?: number;
}

const DEFAULT_TEXT_LIMIT = 4_000;
const DEFAULT_ARTIFACT_LIMIT = 20_000;

/**
 * Flatten a task into something an agent can act on.
 *
 * `input-required` has three different causes (tool gate, sign-in, plain
 * question); callers cannot distinguish them from the state alone, so the shape
 * of the data part decides what we surface.
 */
export function summarizeTask(task: A2ATask, options: SummarizeOptions = {}): TaskSummary {
  const maxText = options.maxText ?? DEFAULT_TEXT_LIMIT;
  const maxArtifact = options.maxArtifact ?? DEFAULT_ARTIFACT_LIMIT;
  const summary: TaskSummary = {
    taskId: task.id,
    contextId: task.contextId,
    state: task.status?.state,
    text: textParts(task)
      .map((part) => part.text as string)
      .join('\n')
      .slice(0, maxText),
    artifact: artifactText(task).slice(0, maxArtifact),
  };

  const data = dataPart(task);
  if (!data) return summary;

  if (typeof data.toolName === 'string' && data.toolName) {
    const rawOptions = Array.isArray(data.options) ? (data.options as ToolOptionView[]) : [];
    summary.needsToolApproval = {
      toolName: data.toolName,
      toolCallId: typeof data.toolCallId === 'string' ? data.toolCallId : undefined,
      command:
        typeof (data.input as Record<string, unknown> | undefined)?.command === 'string'
          ? ((data.input as Record<string, unknown>).command as string)
          : undefined,
      options: rawOptions.map((option) => ({
        optionId: option?.optionId,
        name: option?.name,
        kind: option?.kind,
      })),
      hint: '用 a2a_answer 传 optionId 继续（allow / allow_always / skip / reject）',
    };
  }

  if (data.type === 'approval-request') {
    const preview = (data.preview ?? {}) as Record<string, unknown>;
    const expiresAtMs = typeof data.expiresAtMs === 'number' ? data.expiresAtMs : undefined;
    summary.needsLogin = {
      approvalId: typeof data.approvalId === 'string' ? data.approvalId : undefined,
      authUrl: typeof preview.authUrl === 'string' ? preview.authUrl : undefined,
      expiresAt: expiresAtMs ? new Date(expiresAtMs).toISOString() : undefined,
      hint: '让用户打开 authUrl 授权，任务会自动继续；若要放弃，用 a2a_answer 传 approved:false',
    };
  }

  return summary;
}