import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FakeSocket, view } from "../test-helpers";
import { Room } from "./Room";

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Ann's room, with everything the server has said so far. */
function renderRoom(...messages: object[]) {
  const onLeave = vi.fn();
  render(<Room ticket={{ code: "ABC234", playerId: "p1", seat: 0 }} onLeave={onLeave} />);
  const socket = FakeSocket.instances[0];
  act(() => {
    socket.serverAccepts();
    messages.forEach((message) => socket.serverSends(message));
  });
  return { onLeave, socket };
}

const BOTH = {
  type: "presence",
  players: [
    { name: "Ann", online: true },
    { name: "Ben", online: true },
  ],
};
const GAME = { type: "game", ...view() };
const players = () =>
  [...screen.getByRole("list", { name: "Players" }).children].map((player) => player.textContent);

describe("Room", () => {
  it("shows the link to send while the host is alone", () => {
    renderRoom({ type: "presence", players: [{ name: "Ann", online: true }] });

    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Invite link" }).value).toContain(
      "?room=ABC234",
    );
  });

  it("shows the score once somebody has won", () => {
    const { socket } = renderRoom(BOTH, GAME);
    expect(players()).toEqual(["Ann (you) online", "Ben online"]);

    act(() => socket.serverSends({ type: "game", ...view({ score: { you: 2, them: 1 } }) }));

    expect(players()).toEqual(["Ann (you)2 won online", "Ben1 won online"]);
  });

  it("sends the player back to the lobby when the room is gone", () => {
    const { onLeave, socket } = renderRoom(BOTH);

    act(() => socket.serverCloses(4004));

    expect(onLeave).toHaveBeenCalledWith(expect.stringContaining("has closed"));
  });

  it("stops when the same player goes on in another tab", () => {
    renderRoom(BOTH, GAME);
    expect(document.title).toBe("Your turn · BetaMatch");

    localStorage.setItem(
      "betamatch.last-seat",
      JSON.stringify({ code: "ABC234", playerId: "p1", seat: 0, tab: "another" }),
    );
    act(() => window.dispatchEvent(new Event("storage")));

    expect(screen.getByRole("heading").textContent).toContain("another tab");
    expect(screen.getByRole("button", { name: "Play here" })).toBeTruthy();
    expect(document.title).toBe("BetaMatch");
  });
});
