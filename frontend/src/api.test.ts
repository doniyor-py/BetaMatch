import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, createRoom, joinRoom } from "./api";

function serverRespondsWith(status: number, body: unknown = {}) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createRoom", () => {
  it("posts the name and deck, and gives the host the first seat", async () => {
    const fetchMock = serverRespondsWith(201, { code: "ABC234", player_id: "p1" });

    const ticket = await createRoom("Ann", "famous");

    expect(ticket).toEqual({ code: "ABC234", playerId: "p1", seat: 0 });
    expect(fetchMock).toHaveBeenCalledWith(
      "/rooms",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "Ann", deck: "famous" }),
      }),
    );
  });

  it("explains when the server has no room for another game", async () => {
    serverRespondsWith(503, { detail: "from FastAPI" });

    await expect(createRoom("Ann", "famous")).rejects.toThrow(
      "The server is full right now. Try again in a few minutes.",
    );
  });
});

describe("joinRoom", () => {
  it("uses the tidied-up code and gives the joiner the second seat", async () => {
    const fetchMock = serverRespondsWith(200, { code: "ABC234", player_id: "p2" });

    const ticket = await joinRoom(" abc234 ", "Ben");

    expect(ticket).toEqual({ code: "ABC234", playerId: "p2", seat: 1 });
    expect(fetchMock.mock.calls[0][0]).toBe("/rooms/ABC234/join");
  });

  it.each([
    [404, "There's no room with that code."],
    [409, "That room already has two players."],
    [422, "Names must be 1 to 20 characters."],
  ])("turns a %i into a message the player understands", async (status, message) => {
    serverRespondsWith(status, { detail: "from FastAPI" });

    const failure = joinRoom("ABC234", "Ben");

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toThrow(message);
  });

  it("says so when the server can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(joinRoom("ABC234", "Ben")).rejects.toThrow("Can't reach the server");
  });
});
