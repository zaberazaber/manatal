/**
 * In-process event bus for the Regional API Gateway.
 *
 * Publishes domain events after committed DB transactions. Consumers
 * (e.g. notification workers, analytics) subscribe via standard EventEmitter
 * `.on()` / `.once()` APIs.
 *
 * Requirements: 9.4
 */

import { EventEmitter } from "node:events";

// ─── Event Interfaces ─────────────────────────────────────────────────────────

export interface CandidateStatusChangedEvent {
  type: "CANDIDATE_STATUS_CHANGED";
  candidateId: string;
  jobId: string;
  previousStatusId: string | null;
  newStatusId: string;
  timestamp: string; // ISO 8601
}

// ─── Bus ──────────────────────────────────────────────────────────────────────

class EventBus extends EventEmitter {}

export const eventBus = new EventBus();
