/**
 * Shared helpers for pipeline status management.
 *
 * Requirements: 6.6
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export interface StatusPositionEntry {
  id: string;
  position: number;
}

// ─── Re-sequencing ────────────────────────────────────────────────────────────

/**
 * Given an array of status entries already ordered by position ASC, returns
 * a new array where positions are reassigned to be contiguous starting at 1.
 *
 * Example: positions [2, 5, 8] → [1, 2, 3]
 *
 * The input array must already be sorted by position (ascending).
 *
 * Requirements: 6.6
 */
export function resequencePositions(
  statuses: StatusPositionEntry[]
): StatusPositionEntry[] {
  return statuses.map((s, index) => ({
    id: s.id,
    position: index + 1,
  }));
}
