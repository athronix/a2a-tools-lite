/**
 * Interface layer: the tool surface exposed to MCP clients.
 *
 * Schemas are intentionally permissive about extra keys — MCP clients differ in
 * whether they send `null` for unused fields.
 */
export interface ToolDefinition {
  name: ToolName;
  description: string;
  inputSchema: Record<string, unknown>;
}

export type ToolName = 'a2a_agents' | 'a2a_send' | 'a2a_task' | 'a2a_answer' | 'a2a_cancel';

export const TOOLS: ToolDefinition[] = [
  {
    name: 'a2a_agents',
    description:
      '列出远程 A2A 服务上的 agent 卡片（GET /agents）。用来确认服务可达，并看到 name/version/skills。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: true },
  },
  {
    name: 'a2a_send',
    description:
      '把任务委派给远程 A2A agent 并等待结果。返回 state 与结果正文；若停在 input-required，会给出登录链接或工具授权选项。',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '任务内容（自然语言）' },
        contextId: { type: 'string', description: '可选：复用同一个 A2A 会话上下文' },
        waitSeconds: { type: 'number', description: '最多等待多少秒，默认 600' },
      },
      required: ['prompt'],
      additionalProperties: true,
    },
  },
  {
    name: 'a2a_task',
    description: '查询某个 A2A 任务的当前状态与最新消息（长任务用它轮询）。',
    inputSchema: {
      type: 'object',
      properties: { taskId: { type: 'string' } },
      required: ['taskId'],
      additionalProperties: true,
    },
  },
  {
    name: 'a2a_answer',
    description:
      '回应远程 agent 的等待：工具授权传 optionId（allow/allow_always/skip/reject）；登录卡拒绝传 approved=false。',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        optionId: { type: 'string', description: '工具授权选项 id' },
        approved: { type: 'boolean', description: '登录审批结果：false 表示拒绝并取消任务' },
        approvalId: { type: 'string', description: '登录卡的 approvalId（可选）' },
      },
      required: ['taskId'],
      additionalProperties: true,
    },
  },
  {
    name: 'a2a_cancel',
    description: '取消一个远程 A2A 任务。',
    inputSchema: {
      type: 'object',
      properties: { taskId: { type: 'string' } },
      required: ['taskId'],
      additionalProperties: true,
    },
  },
];