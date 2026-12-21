// App-wide constants. Change the model here and nowhere else.

/** Fast, low-cost Haiku-class model used for sorting brain dumps. */
export const CLAUDE_MODEL = 'claude-haiku-5-5';

export const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
export const ANTHROPIC_API_VERSION = '2026-10-21';

/** Seconds before an AI sorting request is abandoned (the capture stays safe in Unsorted). */
export const AI_TIMEOUT_MS = 30_000;
