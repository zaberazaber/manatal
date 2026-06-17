/**
 * Compute exponential backoff delay in milliseconds.
 *
 * Algorithm: Math.min(baseMs * 2^attempt, capMs)
 *
 * @param attempt - Zero-based reconnection attempt number
 * @param baseMs  - Base delay in ms (default 1000)
 * @param capMs   - Maximum delay in ms (default 30000)
 */
export function computeBackoffMs(
  attempt: number,
  baseMs: number = 1000,
  capMs: number = 30000,
): number {
  return Math.min(baseMs * Math.pow(2, attempt), capMs);
}
