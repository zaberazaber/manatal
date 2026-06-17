/**
 * A named stage within a Job Pipeline.
 * Positions are 1-based integers forming a contiguous sequence with no gaps.
 */
export interface PipelineStatus {
  id: string; // UUID
  jobId: string;
  accountId: string; // tenant scope (denormalized for ORM filter)
  name: string; // unique within job pipeline (case-insensitive)
  position: number; // 1-based, contiguous, no gaps
  createdAt: Date;
}

/**
 * Links a Candidate to a Job Opening and tracks their current pipeline Status.
 */
export interface PipelineEntry {
  id: string; // UUID
  jobId: string;
  candidateId: string;
  accountId: string; // tenant scope
  currentStatusId: string; // FK → pipeline_statuses.id
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Immutable audit record of a single Status transition for a pipeline entry.
 * `fromStatusId` is null for the initial placement (entry creation).
 */
export interface PipelineTransition {
  id: string; // UUID
  pipelineEntryId: string;
  accountId: string; // tenant scope
  fromStatusId: string | null; // null for initial placement
  toStatusId: string;
  performedBy: string; // userId
  occurredAt: Date;
}
