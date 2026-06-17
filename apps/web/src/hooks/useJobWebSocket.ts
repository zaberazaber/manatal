import { useEffect, useRef, useState } from "react";
import { computeBackoffMs } from "../utils/backoff";

export interface CandidateStatusChangedWsEvent {
  type: "CANDIDATE_STATUS_CHANGED";
  candidateId: string;
  jobId: string;
  previousStatusId: string | null;
  newStatusId: string;
  timestamp: string;
}

/**
 * Connects to a WebSocket for a given job and fires `onStatusChanged` whenever
 * a CANDIDATE_STATUS_CHANGED message arrives.
 *
 * Reconnects on close using exponential backoff (up to 30 s).
 */
export function useJobWebSocket(
  wsUrl: string,
  jobId: string,
  onStatusChanged: (event: CandidateStatusChangedWsEvent) => void,
): { isConnected: boolean; reconnecting: boolean } {
  const [isConnected, setIsConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  // Stable ref to the latest callback — avoids stale closure issues
  const onStatusChangedRef = useRef(onStatusChanged);
  useEffect(() => {
    onStatusChangedRef.current = onStatusChanged;
  }, [onStatusChanged]);

  const attemptRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    attemptRef.current = 0;

    function connect() {
      if (unmountedRef.current) return;

      const url = `${wsUrl}?jobId=${encodeURIComponent(jobId)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setIsConnected(true);
        setReconnecting(false);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string);
          if (data?.type === "CANDIDATE_STATUS_CHANGED") {
            onStatusChangedRef.current(data as CandidateStatusChangedWsEvent);
          }
        } catch {
          // Ignore non-JSON messages
        }
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        setIsConnected(false);

        const delay = computeBackoffMs(attemptRef.current);
        attemptRef.current += 1;
        setReconnecting(true);

        timeoutRef.current = setTimeout(() => {
          if (!unmountedRef.current) {
            connect();
          }
        }, delay);
      };

      ws.onerror = () => {
        // onclose will fire after onerror — reconnect logic lives there
        ws.close();
      };
    }

    connect();

    return () => {
      unmountedRef.current = true;
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null; // prevent reconnect on explicit close
        wsRef.current.close();
      }
      setIsConnected(false);
      setReconnecting(false);
    };
  }, [wsUrl, jobId]); // re-run only when URL or jobId changes

  return { isConnected, reconnecting };
}
