/**
 * Notification Service — event bus consumer.
 *
 * Subscribes to the in-process event bus and fans CANDIDATE_STATUS_CHANGED
 * events out to the WebSocket Hub for real-time broadcasting to connected
 * clients.
 *
 * Requirements: 9.4
 */

import { eventBus, type CandidateStatusChangedEvent } from "../events/event-bus.js";
import { broadcastToJob } from "./websocket-hub.js";

// ─── Service ──────────────────────────────────────────────────────────────────

function onCandidateStatusChanged(event: CandidateStatusChangedEvent): void {
  broadcastToJob(event);
}

/**
 * Start the notification service.
 *
 * Registers a listener on the event bus so that CANDIDATE_STATUS_CHANGED
 * events emitted after DB commits are immediately fanned out to all
 * WebSocket clients subscribed to the affected job.
 *
 * Call once during application startup, after `attachWebSocketServer()`.
 */
export function startNotificationService(): void {
  eventBus.on("CANDIDATE_STATUS_CHANGED", onCandidateStatusChanged);
}

/**
 * Stop the notification service (primarily for testing / graceful shutdown).
 */
export function stopNotificationService(): void {
  eventBus.off("CANDIDATE_STATUS_CHANGED", onCandidateStatusChanged);
}
