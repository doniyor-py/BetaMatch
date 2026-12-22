import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import { FakeSocket } from "./test-helpers";
import { saveTicket } from "./ticket";

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  // A server that can't be reached: the lobby has to work without it too.
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const inTheLobby = () => screen.queryByLabelText("Your name") !== null;

describe("App", () => {
  it("starts in the lobby", async () => {
    render(<App />);

    expect(inTheLobby()).toBe(true);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("goes back to this tab's game after a reload, with its link in the address bar", () => {
    saveTicket({ code: "ABC234", playerId: "p1", seat: 0 });
    render(<App />);

    expect(inTheLobby()).toBe(false);
    expect(window.location.search).toBe("?room=ABC234");
    expect(FakeSocket.instances[0].url).toContain("/ws/ABC234/p1");
  });

  it("follows a link to another room instead", async () => {
    saveTicket({ code: "ABC234", playerId: "p1", seat: 0 });
    window.history.replaceState(null, "", "/?room=XYZ789");
    render(<App />);

    expect(await screen.findByText("XYZ789")).toBeTruthy();
    expect(inTheLobby()).toBe(true);
    expect(FakeSocket.instances).toEqual([]);
  });

  it("forgets the seat and the flipped cards when the player leaves", async () => {
    saveTicket({ code: "ABC234", playerId: "p1", seat: 0 });
    localStorage.setItem("betamatch.flipped.p1", "{}");
    vi.stubGlobal("confirm", () => true);
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    expect(inTheLobby()).toBe(true);
    expect(window.location.search).toBe("");
    expect(sessionStorage.length + localStorage.length).toBe(0);
    await screen.findByRole("button", { name: "Try again" });
  });
});
