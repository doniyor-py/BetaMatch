import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { initialRoomState, roomReducer } from "./roomState";
import type { ClientMessage, Ticket } from "./types";

// Close codes the backend uses when it refuses a socket (see main.py).
const CLOSE_ROOM_NOT_FOUND = 4004;
const CLOSE_NOT_IN_ROOM = 4003;
const MAX_RETRY_DELAY_MS = 10_000;

/** "gone" means the server refused us for good, e.g. it restarted and the room is lost. */
export type ConnectionStatus = "connecting" | "online" | "reconnecting" | "gone";

export function socketUrl(
  { code, playerId }: Pick<Ticket, "code" | "playerId">,
  location: Pick<Location, "protocol" | "host"> = window.location,
): string {
  // A page loaded over https (like a tunnel) must use a secure socket too.
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.host}/ws/${code}/${playerId}`;
}

export function useRoomSocket(ticket: Ticket) {
  const [state, dispatch] = useReducer(roomReducer, initialRoomState);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const socketRef = useRef<WebSocket | null>(null);
  const { code, playerId } = ticket;

  useEffect(() => {
    let socket: WebSocket;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false; // set when the component unmounts

    function open() {
      socket = new WebSocket(socketUrl({ code, playerId }));
      socketRef.current = socket;
      socket.onopen = () => {
        attempts = 0;
        setStatus("online");
      };
      socket.onmessage = (event) => dispatch(JSON.parse(event.data));
      socket.onclose = (event) => {
        if (stopped) return;
        if (event.code === CLOSE_ROOM_NOT_FOUND || event.code === CLOSE_NOT_IN_ROOM) {
          setStatus("gone");
          return;
        }
        // Wi-Fi blips, laptop sleep, server restarts: try again, waiting
        // 1s, 2s, 4s... so a down server isn't flooded with attempts.
        setStatus("reconnecting");
        const delay = Math.min(1000 * 2 ** attempts, MAX_RETRY_DELAY_MS);
        attempts += 1;
        retryTimer = setTimeout(open, delay);
      };
    }

    open();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket.close();
    };
  }, [code, playerId]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }, []);

  const dismissError = useCallback(() => dispatch({ type: "dismiss_error" }), []);

  return { ...state, status, send, dismissError };
}
