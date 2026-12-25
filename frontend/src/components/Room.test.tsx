import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FakeSocket, view } from "../test-helpers";
import type { PresencePlayer } from "../types";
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

/** Who is there, with whatever a test says about Ben. */
const presence = (ben: Partial<PresencePlayer> = {}) => ({
  type: "presence",
  players: [
    { name: "Ann", online: true, left: false },
    { name: "Ben", online: true, left: false, ...ben },
  ],
});
const BOTH = presence();
const GAME = { type: "game", ...view() };
const players = () =>
  [...screen.getByRole("list", { name: "Players" }).children].map((player) => player.textContent);

describe("Room", () => {
  it("knows who is who for the friend who joined", () => {
    render(<Room ticket={{ code: "ABC234", playerId: "p2", seat: 1 }} onLeave={vi.fn()} />);
    const question = { question: "Hat?", answer: true, guess: null };
    const history = [
      { ...question, you_asked: true },
      { ...question, you_asked: false },
    ];
    const socket = FakeSocket.instances[0];
    act(() => {
      socket.serverAccepts();
      socket.serverSends(BOTH);
      socket.serverSends({ type: "game", ...view({ your_turn: false, history }) });
    });

    expect(players()).toEqual(["Ann online", "Ben (you) online"]);
    expect(document.querySelector(".players .to-move")?.textContent).toContain("Ann");
    expect(screen.getByText("Waiting for Ann")).toBeTruthy();
    const names = [...document.querySelectorAll(".thread .who")];
    expect(names.map((name) => [name.textContent, name.className])).toEqual([
      ["Ben", "who seat-1"],
      ["Ann", "who seat-0"],
    ]);
  });

  it("shows why a move was turned down, for a few seconds", () => {
    vi.useFakeTimers();
    renderRoom(BOTH, GAME, { type: "error", message: "It's not your turn" });
    expect(screen.getByRole("alert").textContent).toBe("It's not your turn");

    act(() => vi.advanceTimersByTime(4000));

    expect(screen.queryByRole("alert")).toBeNull();
    vi.useRealTimers();
  });

  it("says so while the connection is lost", () => {
    const { socket } = renderRoom(BOTH, GAME);
    expect(screen.queryByText(/Reconnecting/)).toBeNull();

    act(() => socket.serverCloses(1006));

    expect(screen.getByText(/Reconnecting/)).toBeTruthy();
  });

  it("shows the link to send while the host is alone", () => {
    renderRoom({ type: "presence", players: [{ name: "Ann", online: true, left: false }] });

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

  it("points out whose move it is", () => {
    const { socket } = renderRoom(BOTH, GAME);
    const toMove = () => document.querySelector(".players .to-move")?.textContent;
    expect(toMove()).toContain("Ann");

    act(() => socket.serverSends({ type: "game", ...view({ your_turn: false }) }));

    expect(toMove()).toContain("Ben");
  });

  it("tells screen readers what to do, from the start of the game", () => {
    const { socket } = renderRoom(BOTH);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");

    act(() => socket.serverSends(GAME));
    expect(status.textContent).toBe("Your turn");

    act(() => socket.serverSends({ type: "game", ...view({ your_turn: false }) }));
    expect(status.textContent).toBe("Waiting for Ben");
  });

  it("says that a player who lost their connection may be back", () => {
    renderRoom(presence({ online: false }), GAME);

    expect(screen.getByText(/Ben is offline/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back to the start" })).toBeNull();
  });

  it("offers a way out when the other player has left for good", () => {
    const { onLeave } = renderRoom(presence({ online: false, left: true }), GAME);

    expect(screen.getByText(/Ben has left the game/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull(); // nobody to write to
    expect(document.title).toBe("BetaMatch"); // and not "Your turn"
    fireEvent.click(screen.getByRole("button", { name: "Back to the start" }));

    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("says goodbye to the other player, once this one is sure", () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    const { onLeave, socket } = renderRoom(BOTH, GAME);
    const leave = screen.getByRole("button", { name: "Leave" });

    fireEvent.click(leave);
    expect(onLeave).not.toHaveBeenCalled();
    expect(socket.sent).toEqual([]);

    fireEvent.click(leave);
    expect(onLeave).toHaveBeenCalledOnce();
    expect(socket.sent).toEqual([{ type: "leave" }]);
  });

  it("warns that nobody will hear them leave without a connection", () => {
    const confirm = vi.fn().mockReturnValue(false);
    vi.stubGlobal("confirm", confirm);
    const { onLeave, socket } = renderRoom(BOTH, GAME);
    act(() => socket.serverCloses(1006));

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("nobody will be told"));
    expect(onLeave).not.toHaveBeenCalled();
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
