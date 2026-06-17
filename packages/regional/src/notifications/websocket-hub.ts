/**
 * WebSocket Hub — per-job subscription channels.
 *
 * Attaches a WebSocketServer to an existing HTTP server so that it shares
 * the port with Express. Clients connect to `/v1/ws?jobId=<id>` and receive
 * real-time CANDIDATE_STATUS_CHANGED messages for the jobs they subscribe to.
 *
 * Requirements: 9.4
 */

import { WebSocketServer, WebSocket } from "ws";
import type { Server as HttpServer } from "node:http";
import type { CandidateStatusChangedEvent } from "../events/event-bus.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface StatusChangedMessage {
  type: "CANDIDATE_STATUS_CHANGED";
  candidateId: string;
  jobId: string;
  previousStatusId: string | null;
  newStatusId: string;
  timestamp: string;
}

// ─── Per-job subscription map ─────────────────────────────────────────────────

/**
 * Maps jobId → set of connected WebSocket clients subscribed to that job.
 * Exported for testing purposes only.
 */
export const jobSubscriptions = new Map<string, Set<WebSocket>>();

// ─── Internal helpers ─────────────────────────────────────────────────────────

function subscribe(jobId: string, ws: WebSocket): void {
  let clients = jobSubscriptions.get(jobId);
  if (!clients) {
    clients = new Set();
    jobSubscriptions.set(jobId, clients);
  }
  clients.add(ws);
}

function unsubscribe(jobId: string, ws: WebSocket): void {
  const clients = jobSubscriptions.get(jobId);
  if (!clients) return;
  clients.delete(ws);
  if (clients.size === 0) {
    jobSubscriptions.delete(jobId);
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Broadcast a CANDIDATE_STATUS_CHANGED event to all open clients subscribed
 * to the affected jobId.
 */
export function broadcastToJob(event: CandidateStatusChangedEvent): void {
  const clients = jobSubscriptions.get(event.jobId);
  if (!clients || clients.size === 0) return;

  const message: StatusChangedMessage = {
    type: "CANDIDATE_STATUS_CHANGED",
    candidateId: event.candidateId,
    jobId: event.jobId,
    previousStatusId: event.previousStatusId,
    newStatusId: event.newStatusId,
    timestamp: event.timestamp,
  };
  const payload = JSON.stringify(message);

  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

/**
 * Attach a WebSocketServer to an existing HTTP server instance.
 * Clients connect via: `ws://<host>/v1/ws?jobId=<jobId>`
 *
 * Usage:
 * ```typescript
 * import http from "node:http";
 * import { createApp } from "./server.js";
 * import { attachWebSocketServer } from "./notifications/websocket-hub.js";
 *
 * const app = createApp();
 * const server = http.createServer(app);
 * attachWebSocketServer(server);
 * server.listen(3000);
 * ```
 */
export function attachWebSocketServer(server: HttpServer): void {
  const wss = new WebSocketServer({ server, path: "/v1/ws" });

  wss.on("connection", (ws, req) => {
    // Parse jobId from query string: /v1/ws?jobId=xxx
    const url = new URL(req.url ?? "", "http://localhost");
    const jobId = url.searchParams.get("jobId");

    if (!jobId) {
      ws.close(1008, "jobId query parameter is required");
      return;
    }

    subscribe(jobId, ws);

    ws.on("close", () => {
      unsubscribe(jobId, ws);
    });

    ws.on("error", () => {
      unsubscribe(jobId, ws);
    });
  });
}
