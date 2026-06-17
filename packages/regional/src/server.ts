/**
 * Regional API Gateway — Express application factory.
 *
 * Creates an Express app with:
 *   1. JSON body parsing
 *   2. JWT validation middleware (RS256 Bearer token)
 *   3. Account membership + tenant context middleware (X-Account-ID)
 *   4. Global error handler (AtsError → structured JSON, unknown → 500)
 *   5. Not-found handler (404 NOT_FOUND)
 *
 * Route handlers (jobs, candidates, pipeline, etc.) are mounted by the
 * caller after receiving the app from createApp().
 *
 * WebSocket real-time notifications:
 *   The WebSocket hub must be attached to the underlying HTTP server, not the
 *   Express app, because it needs an `http.Server` instance. Use the following
 *   pattern in your entry point:
 *
 *   ```typescript
 *   import http from "node:http";
 *   import { createApp } from "./server.js";
 *   import { attachWebSocketServer } from "./notifications/websocket-hub.js";
 *   import { startNotificationService } from "./notifications/notification-service.js";
 *
 *   const app = createApp();
 *   const server = http.createServer(app);
 *   attachWebSocketServer(server);
 *   startNotificationService();
 *   server.listen(3000);
 *   ```
 *
 * Requirements: 9.4, 11.4, 11.5, 11.6, 12.2, 12.4, 12.5, 12.6
 */

import express, {
  type Application,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import { jwtMiddleware } from "./middleware/auth.js";
import { accountMembershipMiddleware } from "./middleware/account.js";
import { AtsError, ErrorCode } from "@ats/shared";
import { createJobHandler } from "./jobs/create-job.js";
import { listJobsHandler } from "./jobs/list-jobs.js";
import { getJobHandler } from "./jobs/get-job.js";
import { updateJobHandler } from "./jobs/update-job.js";
import { archiveJobHandler } from "./jobs/archive-job.js";
import { getPipelineHandler } from "./pipeline/get-pipeline.js";
import { addPipelineStatusHandler } from "./pipeline/add-pipeline-status.js";
import { updatePipelineStatusHandler } from "./pipeline/update-pipeline-status.js";
import { removePipelineStatusHandler } from "./pipeline/remove-pipeline-status.js";
import { addCandidateToJobHandler } from "./pipeline/add-candidate-to-job.js";
import { transitionStatusHandler } from "./pipeline/transition-status.js";
import { getTransitionHistoryHandler } from "./pipeline/get-transition-history.js";
import { createCandidateHandler } from "./candidates/create-candidate.js";
import { listCandidatesHandler } from "./candidates/list-candidates.js";
import { getCandidateHandler } from "./candidates/get-candidate.js";
import { updateCandidateHandler } from "./candidates/update-candidate.js";
import { attachSkillHandler } from "./candidates/attach-skill.js";
import { removeSkillHandler } from "./candidates/remove-skill.js";

// ─── App Factory ──────────────────────────────────────────────────────────────

/**
 * Creates and configures the Regional API Gateway Express application.
 *
 * @returns Configured Express Application instance ready to listen.
 */
export function createApp(): Application {
  const app = express();

  // ── Body parsing ───────────────────────────────────────────────────────────
  app.use(express.json());

  // ── JWT authentication (all routes) ───────────────────────────────────────
  app.use(jwtMiddleware);

  // ── Account membership + tenant context ───────────────────────────────────
  app.use(accountMembershipMiddleware);

  // ── Job routes ─────────────────────────────────────────────────────────────
  app.post("/v1/jobs", createJobHandler);
  app.get("/v1/jobs", listJobsHandler);
  app.get("/v1/jobs/:jobId", getJobHandler);
  app.patch("/v1/jobs/:jobId", updateJobHandler);
  app.delete("/v1/jobs/:jobId", archiveJobHandler);

  // ── Pipeline routes ────────────────────────────────────────────────────────
  app.get("/v1/jobs/:jobId/pipeline", getPipelineHandler);
  app.post("/v1/jobs/:jobId/pipeline/statuses", addPipelineStatusHandler);
  app.patch("/v1/jobs/:jobId/pipeline/statuses/:statusId", updatePipelineStatusHandler);
  app.delete("/v1/jobs/:jobId/pipeline/statuses/:statusId", removePipelineStatusHandler);

  // ── Pipeline entry routes ─────────────────────────────────────────────────
  app.post("/v1/jobs/:jobId/candidates", addCandidateToJobHandler);
  app.patch("/v1/jobs/:jobId/candidates/:candidateId/status", transitionStatusHandler);
  app.get("/v1/jobs/:jobId/candidates/:candidateId/history", getTransitionHistoryHandler);

  // ── Candidate routes ───────────────────────────────────────────────────────
  app.post("/v1/candidates", createCandidateHandler);
  app.get("/v1/candidates", listCandidatesHandler);
  app.get("/v1/candidates/:candidateId", getCandidateHandler);
  app.patch("/v1/candidates/:candidateId", updateCandidateHandler);
  app.post("/v1/candidates/:candidateId/skills", attachSkillHandler);
  app.delete("/v1/candidates/:candidateId/skills/:skillId", removeSkillHandler);

  // ── Not-found handler ──────────────────────────────────────────────────────
  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "The requested resource was not found.",
    });
  });

  // ── Global error handler ───────────────────────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AtsError) {
      res.status(err.httpStatus).json(err.apiError);
      return;
    }

    res.status(500).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "An unexpected error occurred.",
    });
  });

  return app;
}
