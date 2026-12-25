import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FakeSocket } from "./test-helpers";
import type { Ticket } from "./types";
import { ANSWER_WITHIN_MS, PING_EVERY_MS, socketUrl, useRoomSocket } from "./useRoomSocket";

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

    const players = [{ name: "Ann", online: true, left: false }];
    act(() => {
      latestSocket().serverAccepts();
      latestSocket().serverSends({ type: "presence", players });
    });

    expect(result.current.status).toBe("online");
    expect(result.current.players).toEqual(players);
  });

  it("sends moves as JSON once connected", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());

    expect(result.current.send({ type: "ask", text: "Hat?" })).toBe(true);

    expect(latestSocket().sent).toEqual([{ type: "ask", text: "Hat?" }]);
  });

  it("says so when a move can't be sent", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());
    act(() => latestSocket().serverCloses(1006));

    act(() => {
      expect(result.current.send({ type: "ask", text: "Hat?" })).toBe(false);
    });

    expect(result.current.error).toBe("No connection right now. Try again in a moment.");
  });

  it("reconnects after the connection drops", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());

    act(() => latestSocket().serverCloses(1006));
    expect(result.current.status).toBe("reconnecting");

    act(() => vi.advanceTimersByTime(1000));
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it.each([
    ["the player comes back to the page", document, "visibilitychange"],
    ["the phone is online again", window, "online"],
  ])("reconnects at once when %s", (_, target, event) => {
    renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());
    act(() => target.dispatchEvent(new Event(event)));
    expect(FakeSocket.instances).toHaveLength(1); // still connected

    act(() => latestSocket().serverCloses(1006));
    act(() => target.dispatchEvent(new Event(event)));
    expect(FakeSocket.instances).toHaveLength(2);

    // And the retry that was planned doesn't open a third one.
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("replaces a connection that looks open but doesn't answer", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));
    const dead = latestSocket();
    act(() => dead.serverAccepts());

    act(() => vi.advanceTimersByTime(PING_EVERY_MS));
    expect(dead.sent).toEqual([{ type: "ping" }]);
    act(() => vi.advanceTimersByTime(ANSWER_WITHIN_MS));

    expect(result.current.status).toBe("reconnecting");
    expect(FakeSocket.instances).toHaveLength(2);
    act(() => latestSocket().serverAccepts());
    // The browser notices much later that the old one is gone. Nobody cares by then.
    act(() => dead.serverCloses(1006));
    expect(result.current.status).toBe("online");
  });

  it("keeps a connection that answers", () => {
    renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());

    for (let i = 0; i < 5; i++) {
      act(() => vi.advanceTimersByTime(PING_EVERY_MS));
      act(() => latestSocket().serverSends({ type: "pong" }));
    }

    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("checks the connection at once when the player comes back to the page", () => {
    renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());

    act(() => document.dispatchEvent(new Event("visibilitychange")));

    expect(latestSocket().sent).toEqual([{ type: "ping" }]);
  });

  it("hangs up when the player leaves the page, and connects again if they go back", () => {
    renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());
    const left = latestSocket();

    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(left.readyState).toBe(FakeSocket.CLOSED);

    act(() => window.dispatchEvent(new Event("pageshow")));
    expect(latestSocket()).not.toBe(left);
  });

  it("hands the game over to another tab of the same player", () => {
    const { result } = renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());

    localStorage.setItem("betamatch.last-seat", JSON.stringify({ ...ticket, tab: "another" }));
    act(() => window.dispatchEvent(new Event("storage")));

    expect(result.current.status).toBe("elsewhere");
    expect(latestSocket().readyState).toBe(FakeSocket.CLOSED);
    // Fighting over the seat would break the game in both tabs.
    act(() => window.dispatchEvent(new Event("online")));
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("doesn't come back after the player has left the room", () => {
    const { unmount } = renderHook(() => useRoomSocket(ticket));
    act(() => latestSocket().serverAccepts());
    act(() => vi.advanceTimersByTime(PING_EVERY_MS)); // waiting for the answer to a ping

    unmount();
    expect(latestSocket().readyState).toBe(FakeSocket.CLOSED);
    latestSocket().serverCloses(1005); // the browser reports it a moment later
    vi.advanceTimersByTime(60_000);

    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("waits longer between tries while the server is down, and starts over once it's back", () => {
    renderHook(() => useRoomSocket(ticket));
    const failAndWait = (ms: number) => {
      act(() => latestSocket().serverCloses(1006));
      act(() => vi.advanceTimersByTime(ms));
      return FakeSocket.instances.length;
    };

    expect(failAndWait(1000)).toBe(2);
    expect(failAndWait(1000)).toBe(2);
    act(() => vi.advanceTimersByTime(1000));
    expect(FakeSocket.instances).toHaveLength(3);
    for (let i = 4; i <= 10; i++) {
      expect(failAndWait(10_000)).toBe(i); // never longer than this
    }

    act(() => latestSocket().serverAccepts());
    expect(failAndWait(1000)).toBe(11);
  });

  it.each([4003, 4004])("stops trying when the server refuses it for good (%i)", (code) => {
    const { result } = renderHook(() => useRoomSocket(ticket));

    act(() => latestSocket().serverCloses(code));
    act(() => window.dispatchEvent(new Event("online")));
    act(() => vi.advanceTimersByTime(60_000));

    expect(result.current.status).toBe("gone");
    expect(FakeSocket.instances).toHaveLength(1);
  });
});
