import type { JobLifecycleStatus } from "./common.js";

/**
 * Job Opening stored in a Regional Plane.
 */
export interface Job {
  id: string; // UUID
  accountId: string; // tenant scope
  title: string; // 1–200 chars
  description: string | null;
  lifecycleStatus: JobLifecycleStatus;
  createdBy: string; // userId
  createdAt: Date;
  updatedAt: Date;
  /** Set on soft-delete/archive. */
  deletedAt: Date | null;
}
