/**
 * @ats/global — Global Plane package entry point.
 *
 * Exports:
 *   - Hono app instance (server)
 *   - Database schema (Drizzle ORM table definitions + inferred row types)
 *   - Database client
 *   - Auth: registration handler, password policy validator
 *   - Auth: lockout / rate-limiting helpers
 */

// Hono application
export { default as app } from "./server.js";

// Database schema & inferred types
export * from "./db/schema.js";

// Database client
export { db, getDb } from "./db/client.js";

// Auth — registration
export { registerHandler, validatePasswordPolicy } from "./auth/register.js";

// Auth — login + JWT
export { loginHandler } from "./auth/login.js";
export { signJwt, verifyJwt, getPublicKey } from "./auth/jwt.js";

// Auth — refresh token rotation
export { refreshHandler } from "./auth/refresh.js";

// Auth — lockout / rate-limiting
export {
  hashEmail,
  checkLockout,
  recordFailedAttempt,
  clearAttempts,
} from "./auth/lockout.js";

export {
  guardLockout,
  onLoginFailure,
  onLoginSuccess,
} from "./auth/rate-limit-middleware.js";

// Accounts — creation, listing, and update
export { createAccountHandler, validateAccountName, ACCOUNT_NAME_PATTERN, ACCOUNT_NAME_MAX_LENGTH } from "./accounts/create-account.js";
export { listAccountsHandler } from "./accounts/list-accounts.js";
export { updateAccountHandler } from "./accounts/update-account.js";

// Invitations — creation, retrieval, and acceptance
export { createInvitationHandler, isValidEmail } from "./invitations/create-invitation.js";
export { getInvitationHandler } from "./invitations/get-invitation.js";
export { acceptInvitationHandler } from "./invitations/accept-invitation.js";

// Skills — listing, creation, and update/deactivation
export { getSkillsHandler } from "./skills/get-skills.js";
export { createSkillHandler, validateSkillName, isUniqueViolation, SKILL_NAME_MAX_LENGTH } from "./skills/create-skill.js";
export { updateSkillHandler } from "./skills/update-skill.js";

// Middleware — auth, pagination utilities, error handlers
export { authMiddleware } from "./middleware/auth-middleware.js";
export type { AuthJwtPayload, AccountClaim } from "./middleware/auth-middleware.js";
export {
  checkAccountMembership,
  proxyToRegion,
  getRegionalGatewayUrl,
} from "./middleware/account-middleware.js";
export {
  parsePaginationParams,
  paginatedResponse,
  globalErrorHandler,
  notFoundHandler,
} from "./middleware/pagination.js";
