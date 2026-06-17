/**
 * Unit tests for the notification service and WebSocket hub.
 * No real WebSocket server or database connection required.
 *
 * Requirements: 9.4
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { WebSocket } from "ws";
import { eventBus, type CandidateStatusChangedEvent } from "../events/event-bus.js";
import {
  broadcastToJob,
  jobSubscriptions,
} from "../notifications/websocket-hub.js";
import {
  startNotificationService,
  stopNotificationService,
} from "../notifications/notification-service.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeEvent(overrides: Partial<CandidateStatusChangedEvent> = {}): CandidateStatusChangedEvent {
  return {
    type: "CANDIDATE_STATUS_CHANGED",
    candidateId: "cand-1",
    jobId: "job-1",
    previousStatusId: "status-old",
    newStatusId: "status-new",
    timestamp: "2025-01-15T10:00:00.000Z",
    ...overrides,
  };
}

/**
 * Create a mock WebSocket object with controllable readyState and a spy on send.
 */
function makeMockWs(readyState: number = WebSocket.OPEN): WebSocket {
  return {
    readyState,
    send: vi.fn(),
  } as unknown as WebSocket;
}

// ─── WebSocket Hub — broadcastToJob ───────────────────────────────────────────

describe("broadcastToJob", () => {
  beforeEach(() => {
    // Clean up subscriptions between tests
    jobSubscriptions.clear();
  });

  it("sends a message to all OPEN clients subscribed to the affected jobId", () => {
    const ws1 = makeMockWs(WebSocket.OPEN);
    const ws2 = makeMockWs(WebSocket.OPEN);
    const jobId = "job-abc";

    jobSubscriptions.set(jobId, new Set([ws1, ws2]));

    const event = makeEvent({ jobId });
    broadcastToJob(event);

    const expected = JSON.stringify({
      type: "CANDIDATE_STATUS_CHANGED",
      candidateId: event.candidateId,
      jobId,
      previousStatusId: event.previousStatusId,
      newStatusId: event.newStatusId,
      timestamp: event.timestamp,
    });

    expect(ws1.send).toHaveBeenCalledOnce();
    expect(ws1.send).toHaveBeenCalledWith(expected);
    expect(ws2.send).toHaveBeenCalledOnce();
    expect(ws2.send).toHaveBeenCalledWith(expected);
  });

  it("does not send to clients subscribed to a different jobId", () => {
    const wsCorrect = makeMockWs(WebSocket.OPEN);
    const wsOther = makeMockWs(WebSocket.OPEN);

    jobSubscriptions.set("job-target", new Set([wsCorrect]));
    jobSubscriptions.set("job-other", new Set([wsOther]));

    broadcastToJob(makeEvent({ jobId: "job-target" }));

    expect(wsCorrect.send).toHaveBeenCalledOnce();
    expect(wsOther.send).not.toHaveBeenCalled();
  });

  it("skips clients whose readyState is not OPEN", () => {
    const wsOpen = makeMockWs(WebSocket.OPEN);
    const wsClosed = makeMockWs(WebSocket.CLOSED);
    const wsConnecting = makeMockWs(WebSocket.CONNECTING);

    jobSubscriptions.set("job-1", new Set([wsOpen, wsClosed, wsConnecting]));

    broadcastToJob(makeEvent({ jobId: "job-1" }));

    expect(wsOpen.send).toHaveBeenCalledOnce();
    expect(wsClosed.send).not.toHaveBeenCalled();
    expect(wsConnecting.send).not.toHaveBeenCalled();
  });

  it("does nothing when no clients are subscribed to the jobId", () => {
    // No subscription set up — should not throw
    expect(() => broadcastToJob(makeEvent({ jobId: "job-nobody" }))).not.toThrow();
  });

  it("serialises previousStatusId as null when null", () => {
    const ws = makeMockWs(WebSocket.OPEN);
    jobSubscriptions.set("job-1", new Set([ws]));

    const event = makeEvent({ jobId: "job-1", previousStatusId: null });
    broadcastToJob(event);

    const payload = JSON.parse((ws.send as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
    expect(payload.previousStatusId).toBeNull();
  });
});

// ─── Notification Service ─────────────────────────────────────────────────────

describe("startNotificationService", () => {
  beforeEach(() => {
    jobSubscriptions.clear();
    startNotificationService();
  });

  afterEach(() => {
    stopNotificationService();
    jobSubscriptions.clear();
  });

  it("subscribes to CANDIDATE_STATUS_CHANGED events and fans out to broadcastToJob", () => {
    const ws = makeMockWs(WebSocket.OPEN);
    const jobId = "job-notify";
    jobSubscriptions.set(jobId, new Set([ws]));

    const event = makeEvent({ jobId });
    eventBus.emit("CANDIDATE_STATUS_CHANGED", event);

    expect(ws.send).toHaveBeenCalledOnce();
    const payload = JSON.parse((ws.send as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
    expect(payload.type).toBe("CANDIDATE_STATUS_CHANGED");
    expect(payload.candidateId).toBe(event.candidateId);
    expect(payload.jobId).toBe(jobId);
    expect(payload.newStatusId).toBe(event.newStatusId);
  });

  it("does not send after stopNotificationService is called", () => {
    stopNotificationService(); // stop immediately

    const ws = makeMockWs(WebSocket.OPEN);
    jobSubscriptions.set("job-1", new Set([ws]));

    eventBus.emit("CANDIDATE_STATUS_CHANGED", makeEvent({ jobId: "job-1" }));

    expect(ws.send).not.toHaveBeenCalled();

    // re-register for afterEach cleanup to be a no-op
    startNotificationService();
    stopNotificationService();
  });
});
