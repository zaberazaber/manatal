/**
 * Global Plane — Hono application instance.
 *
 * Mounts all Global Plane routes:
 *   POST  /v1/auth/register          → user registration
 *   POST  /v1/auth/login             → credential verification + JWT issuance
 *   POST  /v1/auth/refresh           → single-use refresh token rotation
 *   POST  /v1/accounts               → account creation (task 6.1)
 *   GET   /v1/accounts                           → list accounts for authenticated user (task 6.5)
 *   PATCH /v1/accounts/:accountId               → update account name (task 6.5)
 *   POST  /v1/accounts/:accountId/invitations   → invitation creation (task 7.1)
 *   GET   /v1/invitations/:token                → retrieve invitation details (task 7.4)
 *   POST  /v1/invitations/:token/accept         → accept invitation (task 7.4)
 *   GET   /v1/skills                            → list active skills (task 9.1)
 *   POST  /v1/skills                            → create skill (task 9.1)
 *   PATCH /v1/skills/:skillId                   → update/deactivate skill (task 9.1)
 *
 * Global middleware (task 10):
 *   - JWT authentication on all routes except public auth endpoints
 *   - Global error handler (AtsError → structured JSON, unknown → 500)
 *   - Not-found handler (404 NOT_FOUND)
 */

import { Hono } from "hono";
import { registerHandler } from "./auth/register.js";
import { loginHandler } from "./auth/login.js";
import { refreshHandler } from "./auth/refresh.js";
import { createAccountHandler } from "./accounts/create-account.js";
import { listAccountsHandler } from "./accounts/list-accounts.js";
import { updateAccountHandler } from "./accounts/update-account.js";
import { createInvitationHandler } from "./invitations/create-invitation.js";
import { getInvitationHandler } from "./invitations/get-invitation.js";
import { acceptInvitationHandler } from "./invitations/accept-invitation.js";
import { getSkillsHandler } from "./skills/get-skills.js";
import { createSkillHandler } from "./skills/create-skill.js";
import { updateSkillHandler } from "./skills/update-skill.js";
import { authMiddleware } from "./middleware/auth-middleware.js";
import { globalErrorHandler, notFoundHandler } from "./middleware/pagination.js";
import type { AuthJwtPayload } from "./middleware/auth-middleware.js";

// ─── Typed context variables ──────────────────────────────────────────────────

type Variables = {
  jwtPayload: AuthJwtPayload;
  accountId: string;
  userRole: string;
};

const app = new Hono<{ Variables: Variables }>();

// ── Global middleware ─────────────────────────────────────────────────────────
app.use("*", authMiddleware);

// ── Auth routes ───────────────────────────────────────────────────────────────
app.post("/v1/auth/register", registerHandler);
app.post("/v1/auth/login", loginHandler);
app.post("/v1/auth/refresh", refreshHandler);

// ── Account routes ────────────────────────────────────────────────────────────
app.post("/v1/accounts", createAccountHandler);
app.get("/v1/accounts", listAccountsHandler);
app.patch("/v1/accounts/:accountId", updateAccountHandler);

// ── Invitation routes ─────────────────────────────────────────────────────────
app.post("/v1/accounts/:accountId/invitations", createInvitationHandler);
app.get("/v1/invitations/:token", getInvitationHandler);
app.post("/v1/invitations/:token/accept", acceptInvitationHandler);

// ── Skills routes ─────────────────────────────────────────────────────────────
app.get("/v1/skills", getSkillsHandler);
app.post("/v1/skills", createSkillHandler);
app.patch("/v1/skills/:skillId", updateSkillHandler);

// ── Global error and not-found hooks ─────────────────────────────────────────
app.onError(globalErrorHandler);
app.notFound(notFoundHandler);

export default app;
