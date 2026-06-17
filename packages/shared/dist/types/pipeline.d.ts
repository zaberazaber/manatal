/**
 * A named stage within a Job Pipeline.
 * Positions are 1-based integers forming a contiguous sequence with no gaps.
 */
export interface PipelineStatus {
    id: string;
    jobId: string;
    accountId: string;
    name: string;
    position: number;
    createdAt: Date;
}
/**
 * Links a Candidate to a Job Opening and tracks their current pipeline Status.
 */
export interface PipelineEntry {
    id: string;
    jobId: string;
    candidateId: string;
    accountId: string;
    currentStatusId: string;
    createdAt: Date;
    updatedAt: Date;
}
/**
 * Immutable audit record of a single Status transition for a pipeline entry.
 * `fromStatusId` is null for the initial placement (entry creation).
 */
export interface PipelineTransition {
    id: string;
    pipelineEntryId: string;
    accountId: string;
    fromStatusId: string | null;
    toStatusId: string;
    performedBy: string;
    occurredAt: Date;
}
//# sourceMappingURL=pipeline.d.ts.map