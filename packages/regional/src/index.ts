/**
 * @ats/regional — Regional Plane package entry point.
 *
 * Exports:
 *   - Regional Store database schema (Drizzle ORM table definitions + row types)
 *   - Database client
 *   - Tenant-scoped query helpers
 *   - Regional API Gateway server factory
 *   - Middleware (JWT auth, account membership, pagination)
 */

// Database schema & inferred types
export * from "./db/schema.js";

// Database client
export { db, getDb } from "./db/client.js";

// Tenant-scoped query helpers
export {
  tenantCondition,
  withTenantCondition,
  assertTenantRecord,
} from "./db/tenant-query.js";

// Regional API Gateway server factory
export { createApp } from "./server.js";

// Middleware
export {
  jwtMiddleware,
  setPublicKeyForTesting,
  type AccountClaim,
  type AuthJwtPayload,
} from "./middleware/auth.js";

export {
  accountMembershipMiddleware,
  getCachedMembership,
  setCachedMembership,
  clearMembershipCache,
  membershipCache,
} from "./middleware/account.js";

export {
  parsePaginationParams,
  paginatedResponse,
  type PaginationParams,
  type PaginatedResult,
} from "./middleware/pagination.js";

// Job handlers and helpers
export { createJobHandler, validateJobTitle, DEFAULT_PIPELINE_STATUSES, JOB_TITLE_MAX_LENGTH } from "./jobs/create-job.js";
export { listJobsHandler } from "./jobs/list-jobs.js";
export { getJobHandler } from "./jobs/get-job.js";
export { updateJobHandler, isValidLifecycleTransition } from "./jobs/update-job.js";
export { archiveJobHandler } from "./jobs/archive-job.js";

// Pipeline handlers and helpers
export { getPipelineHandler } from "./pipeline/get-pipeline.js";
export { addPipelineStatusHandler, validateStatusName, STATUS_NAME_MAX_LENGTH } from "./pipeline/add-pipeline-status.js";
export { updatePipelineStatusHandler } from "./pipeline/update-pipeline-status.js";
export { removePipelineStatusHandler } from "./pipeline/remove-pipeline-status.js";
export { resequencePositions } from "./pipeline/pipeline-helpers.js";
export type { StatusPositionEntry } from "./pipeline/pipeline-helpers.js";

// Candidate handlers and helpers
export {
  createCandidateHandler,
  validateName,
  validateEmail,
  validatePhone,
  validateCandidateContact,
} from "./candidates/create-candidate.js";
export { listCandidatesHandler } from "./candidates/list-candidates.js";
export { getCandidateHandler } from "./candidates/get-candidate.js";
export { updateCandidateHandler } from "./candidates/update-candidate.js";
export {
  attachSkillHandler,
  setSkillValidator,
  resetSkillValidator,
  type SkillValidator,
} from "./candidates/attach-skill.js";
export { removeSkillHandler } from "./candidates/remove-skill.js";

// Pipeline entry and transition handlers
export { addCandidateToJobHandler } from "./pipeline/add-candidate-to-job.js";
export { transitionStatusHandler } from "./pipeline/transition-status.js";
export { getTransitionHistoryHandler } from "./pipeline/get-transition-history.js";

// Event bus
export { eventBus, type CandidateStatusChangedEvent } from "./events/event-bus.js";

// Notification service & WebSocket hub
export { attachWebSocketServer, broadcastToJob } from "./notifications/websocket-hub.js";
export { startNotificationService, stopNotificationService } from "./notifications/notification-service.js";
