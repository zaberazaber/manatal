/**
 * Unit tests for pipeline entry service helpers and the event bus.
 * No database connection required.
 *
 *   - eventBus: emit + listener receives event with correct shape
 *   - CROSS_ACCOUNT_REFERENCE: error code value check
 *
 * Requirements: 8.1, 8.2, 8.3, 9.4
 */

import { describe, it, expect, vi } from "vitest";
import { eventBus, type CandidateStatusChangedEvent } from "../events/event-bus.js";
import { ErrorCode } from "@ats/shared";

// ─── Event bus ────────────────────────────────────────────────────────────────

describe("eventBus", () => {
  it("delivers a CANDIDATE_STATUS_CHANGED event to a registered listener", () => {
    const listener = vi.fn();
    eventBus.on("CANDIDATE_STATUS_CHANGED", listener);

    const event: CandidateStatusChangedEvent = {
      type: "CANDIDATE_STATUS_CHANGED",
      candidateId: "cand-123",
      jobId: "job-456",
      previousStatusId: "status-old",
      newStatusId: "status-new",
      timestamp: new Date().toISOString(),
    };

    eventBus.emit("CANDIDATE_STATUS_CHANGED", event);

    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith(event);

    // Cleanup
    eventBus.off("CANDIDATE_STATUS_CHANGED", listener);
  });

  it("delivers the event with the correct shape", () => {
    let received: CandidateStatusChangedEvent | undefined;
    const listener = (e: CandidateStatusChangedEvent) => {
      received = e;
    };
    eventBus.on("CANDIDATE_STATUS_CHANGED", listener);

    const now = new Date().toISOString();
    const event: CandidateStatusChangedEvent = {
      type: "CANDIDATE_STATUS_CHANGED",
      candidateId: "cand-abc",
      jobId: "job-xyz",
      previousStatusId: null,
      newStatusId: "status-1",
      timestamp: now,
    };

    eventBus.emit("CANDIDATE_STATUS_CHANGED", event);

    expect(received).toBeDefined();
    expect(received!.type).toBe("CANDIDATE_STATUS_CHANGED");
    expect(received!.candidateId).toBe("cand-abc");
    expect(received!.jobId).toBe("job-xyz");
    expect(received!.previousStatusId).toBeNull();
    expect(received!.newStatusId).toBe("status-1");
    expect(received!.timestamp).toBe(now);

    // Cleanup
    eventBus.off("CANDIDATE_STATUS_CHANGED", listener);
  });

  it("does not deliver to a listener that has been removed", () => {
    const listener = vi.fn();
    eventBus.on("CANDIDATE_STATUS_CHANGED", listener);
    eventBus.off("CANDIDATE_STATUS_CHANGED", listener);

    eventBus.emit("CANDIDATE_STATUS_CHANGED", {
      type: "CANDIDATE_STATUS_CHANGED",
      candidateId: "c",
      jobId: "j",
      previousStatusId: null,
      newStatusId: "s",
      timestamp: new Date().toISOString(),
    });

    expect(listener).not.toHaveBeenCalled();
  });

  it("delivers to multiple listeners independently", () => {
    const listener1 = vi.fn();
    const listener2 = vi.fn();
    eventBus.on("CANDIDATE_STATUS_CHANGED", listener1);
    eventBus.on("CANDIDATE_STATUS_CHANGED", listener2);

    eventBus.emit("CANDIDATE_STATUS_CHANGED", {
      type: "CANDIDATE_STATUS_CHANGED",
      candidateId: "c",
      jobId: "j",
      previousStatusId: "old",
      newStatusId: "new",
      timestamp: new Date().toISOString(),
    });

    expect(listener1).toHaveBeenCalledOnce();
    expect(listener2).toHaveBeenCalledOnce();

    // Cleanup
    eventBus.off("CANDIDATE_STATUS_CHANGED", listener1);
    eventBus.off("CANDIDATE_STATUS_CHANGED", listener2);
  });
});

// ─── Error code values ────────────────────────────────────────────────────────

describe("ErrorCode — pipeline entry codes", () => {
  it("CROSS_ACCOUNT_REFERENCE has the correct string value", () => {
    expect(ErrorCode.CROSS_ACCOUNT_REFERENCE).toBe("CROSS_ACCOUNT_REFERENCE");
  });

  it("DUPLICATE_PIPELINE_ENTRY has the correct string value", () => {
    expect(ErrorCode.DUPLICATE_PIPELINE_ENTRY).toBe("DUPLICATE_PIPELINE_ENTRY");
  });

  it("JOB_CLOSED has the correct string value", () => {
    expect(ErrorCode.JOB_CLOSED).toBe("JOB_CLOSED");
  });

  it("STATUS_NOT_FOUND has the correct string value", () => {
    expect(ErrorCode.STATUS_NOT_FOUND).toBe("STATUS_NOT_FOUND");
  });
});
