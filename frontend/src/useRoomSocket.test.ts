import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Ticket } from "./types";
import { socketUrl, useRoomSocket } from "./useRoomSocket";

/** Stands in for the browser's WebSocket so tests control when it opens, talks and drops. */
class FakeSocket {
  static readonly OPEN = 1;
  static instances: FakeSocket[] = [];

  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;

  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.readyState = 3;
  }

  // Helpers that play the server's part.
  serverAccepts() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  serverSends(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  serverCloses(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const ticket: Ticket = { code: "ABC234", playerId: "p1", seat: 0 };
const latestSocket = () => FakeSocket.instances.at(-1)!;

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("socketUrl", () => {
  it("uses a secure socket when the page came over https", () => {
    expect(socketUrl(ticket, { protocol: "https:", host: "play.example.com" })).toBe(
      "wss://play.example.com/ws/ABC234/p1",
    );
    expect(socketUrl(ticket, { protocol: "http:", host: "192.168.1.20:8000" })).toBe(
      "ws://192.168.1.20:8000/ws/ABC234/p1",
    );
  });
});

describe("useRoomSocket", () => {
  it("applies what the server sends", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));

    act(() => {
      latestSocket().serverAccepts();
      latestSocket().serverSends({ type: "presence", players: [{ name: "Ann", online: true }] });
    });

    expect(result.current.status).toBe("online");
    expect(result.current.players).toEqual([{ name: "Ann", online: true }]);
  });

  it("sends moves as JSON once connected", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());

    act(() => result.current.send({ type: "ask", text: "Hat?" }));

    expect(latestSocket().sent).toEqual([{ type: "ask", text: "Hat?" }]);
  });

  it("reconnects after the connection drops", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());

    act(() => latestSocket().serverCloses(1006));
    expect(result.current.status).toBe("reconnecting");

    act(() => vi.advanceTimersByTime(1000));
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("stops trying when the server says the room is gone", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));

    act(() => latestSocket().serverCloses(4004));
    act(() => vi.advanceTimersByTime(60_000));

    expect(result.current.status).toBe("gone");
    expect(FakeSocket.instances).toHaveLength(1);
  });
});
