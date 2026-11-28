/**
 * Configuration: where the service is, and which bearer it expects.
 *
 * The token is deliberately *not* part of the MCP server config file — it is read
 * from the A2A service's own config (`~/.workbuddy-a2a/config.json`), which the
 * service already protects. That keeps secrets out of `mcp.json`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface BridgeConfig {
  serviceUrl: string;
  token: string;
  deadlineMs: number;
  pollMs: number;
}

const DEFAULT_URL = 'http://127.0.0.1:8787/';
const DEFAULT_DEADLINE_MS = 600_000;
const DEFAULT_POLL_MS = 2_000;

export function normalizeUrl(raw: string): string {
  const trimmed = (raw || DEFAULT_URL).trim();
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function defaultConfigPath(): string {
  return path.join(os.homedir(), '.workbuddy-a2a', 'config.json');
}

function readTokenFromFile(file: string): string {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { token?: unknown };
    return typeof parsed.token === 'string' ? parsed.token.trim() : '';
  } catch {
    return '';
  }
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Resolution order: explicit env token → service config file → empty.
 * An empty token is allowed (the service may run without auth on loopback).
 */
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  readToken: (file: string) => string = readTokenFromFile,
): BridgeConfig {
  const explicit = (env.A2A_SERVICE_TOKEN ?? '').trim();
  const token = explicit || readToken(env.A2A_SERVICE_CONFIG || defaultConfigPath());
  return {
    serviceUrl: normalizeUrl(env.A2A_SERVICE_URL ?? DEFAULT_URL),
    token,
    deadlineMs: positiveInt(env.A2A_DEADLINE_MS, DEFAULT_DEADLINE_MS),
    pollMs: positiveInt(env.A2A_POLL_MS, DEFAULT_POLL_MS),
  };
}