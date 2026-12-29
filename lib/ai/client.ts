/**
 * The model client. Uses the official Anthropic SDK; the API key comes from
 * the environment (a Cloudflare secret in production, .dev.vars locally) and
 * never reaches the browser. When no key is configured the service falls back
 * to deterministic narratives.
 */

import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_MODEL = 'claude-opus-5';

export interface ModelConfig {
  apiKey: string | undefined;
  model: string;
}

export function readModelConfig(env: { ANTHROPIC_API_KEY?: string; AI_MODEL?: string }): ModelConfig {
  return { apiKey: env.ANTHROPIC_API_KEY?.trim() || undefined, model: env.AI_MODEL?.trim() || DEFAULT_MODEL };
}

export function createAnthropic(config: ModelConfig): Anthropic | null {
  if (!config.apiKey) return null;
  return new Anthropic({ apiKey: config.apiKey, maxRetries: 2, timeout: 90_000 });
}
