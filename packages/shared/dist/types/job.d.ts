import type { JobLifecycleStatus } from "./common.js";
/**
 * Job Opening stored in a Regional Plane.
 */
export interface Job {
    id: string;
    accountId: string;
    title: string;
    description: string | null;
    lifecycleStatus: JobLifecycleStatus;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
    /** Set on soft-delete/archive. */
    deletedAt: Date | null;
}
//# sourceMappingURL=job.d.ts.map