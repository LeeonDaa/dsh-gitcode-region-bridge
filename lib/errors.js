/** Error type with a stable, model-visible code and no secret-bearing fields. */
export class BridgeError extends Error {
  /**
   * @param {string} code Stable machine-readable code.
   * @param {string} message Safe message for the agent and logs.
   * @param {{ ambiguous?: boolean, retryable?: boolean, retryAfterMs?: number, status?: number }} [options]
   *   Transport metadata; never includes credential values.
   */
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
    this.ambiguous = options.ambiguous === true;
    if (options.retryable !== undefined) this.retryable = options.retryable === true;
    if (options.retryAfterMs !== undefined) this.retryAfterMs = options.retryAfterMs;
    if (options.status !== undefined) this.status = options.status;
  }
}

/** Render an unknown failure without assuming it is an Error. */
export function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
