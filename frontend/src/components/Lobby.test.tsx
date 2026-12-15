import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Lobby } from "./Lobby";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify({ code: "ABC234", player_id: "p1" }))),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

function renderLobby(invitedTo = "") {
  const onEnter = vi.fn();
  render(<Lobby invitedTo={invitedTo} notice={null} onEnter={onEnter} />);
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ann" } });
  return onEnter;
}

/** Click a button, wait for the lobby to enter the room, and return [path, body] of the request. */
async function requestAfterClicking(button: string, onEnter: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole("button", { name: button }));
  await waitFor(() => expect(onEnter).toHaveBeenCalledOnce());
  const [path, init] = fetchMock.mock.calls[0];
  return [path, JSON.parse(init.body)];
}

describe("Lobby", () => {
  it("creates a room with the classic deck by default", async () => {
    const onEnter = renderLobby();

    expect(screen.getByRole<HTMLInputElement>("radio", { name: /Classic/ }).checked).toBe(true);
    expect(await requestAfterClicking("Create a room", onEnter)).toEqual([
      "/rooms",
      { name: "Ann", deck: "classic" },
    ]);
  });

  it("creates a room with the deck the player chose", async () => {
    const onEnter = renderLobby();

    fireEvent.click(screen.getByRole("radio", { name: /Famous people/ }));

    expect(await requestAfterClicking("Create a room", onEnter)).toEqual([
      "/rooms",
      { name: "Ann", deck: "famous" },
    ]);
  });

  it("doesn't ask an invited player for a deck: the room already has one", async () => {
    const onEnter = renderLobby("ABC234");

    expect(screen.queryByRole("radio")).toBeNull();
    expect(await requestAfterClicking("Join the game", onEnter)).toEqual([
      "/rooms/ABC234/join",
      { name: "Ann" },
    ]);
  });

  it("lets an invited player start their own room and choose its deck", () => {
    renderLobby("ABC234");

    fireEvent.click(screen.getByRole("button", { name: "Start my own room instead" }));

    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Create a room" })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Your name").value).toBe("Ann");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
