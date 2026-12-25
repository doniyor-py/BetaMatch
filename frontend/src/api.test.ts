import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, createRoom, getRoom, joinRoom } from "./api";

function serverRespondsWith(status: number, body: unknown = {}) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createRoom", () => {
  it.each([
    ["everyone", { cards: 50 }, { name: "Ann", cards: 50 }],
    ["chosen people", { cards: 75, people: ["adele"] }, { name: "Ann", cards: 75, people: ["adele"] }],
  ])("posts the name and the options, and gives the host the first seat (%s)", async (_, options, body) => {
    const fetchMock = serverRespondsWith(201, { code: "ABC234", player_id: "p1" });

    const ticket = await createRoom("Ann", options);

    expect(ticket).toEqual({ code: "ABC234", playerId: "p1", seat: 0 });
    const [path, init] = fetchMock.mock.calls[0];
    expect([path, init.method, JSON.parse(init.body)]).toEqual(["/rooms", "POST", body]);
  });

  it("explains when the server has no room for another game", async () => {
    serverRespondsWith(503, { detail: "from FastAPI" });

    await expect(createRoom("Ann", { cards: 50 })).rejects.toThrow(
      "The server is full right now. Try again in a few minutes.",
    );
  });

  it("passes on what the server says is wrong with the choice", async () => {
    serverRespondsWith(422, { detail: "Choose at least 50 people" });

    await expect(createRoom("Ann", { cards: 50 })).rejects.toThrow("Choose at least 50 people.");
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
    [404, "from our own code", "There's no room with that code."],
    [409, "from our own code", "That room already has two players."],
    [422, [{ msg: "from FastAPI's own checks" }], "Names must be 1 to 20 characters."],
  ])("turns a %i into a message the player understands", async (status, detail, message) => {
    serverRespondsWith(status, { detail });

    const failure = joinRoom("ABC234", "Ben");

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toThrow(message);
  });

  it("says so when the server can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(joinRoom("ABC234", "Ben")).rejects.toThrow("Can't reach the server");
  });
});

describe("getRoom", () => {
  it("looks a room up by its code", async () => {
    const room = { code: "ABC234", players: ["Ann"], is_full: false, cards: 50 };
    const fetchMock = serverRespondsWith(200, room);

    expect(await getRoom("abc234")).toEqual(room);
    expect(fetchMock.mock.calls[0][0]).toBe("/rooms/ABC234");
  });

  it("doesn't wait forever for an answer", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    vi.stubGlobal("fetch", (_: string, init: RequestInit) =>
      init.signal?.aborted ? Promise.reject(init.signal.reason) : new Promise(() => {}),
    );

    await expect(getRoom("ABC234")).rejects.toThrow("Can't reach the server");
    // A sleeping server on Render needs about a minute.
    expect(timeout.mock.calls[0][0]).toBeGreaterThan(60_000);
    vi.restoreAllMocks();
  });

  it("tells a closed room apart from a server that can't be reached", async () => {
    serverRespondsWith(404);
    await expect(getRoom("ABC234")).rejects.toMatchObject({ status: 404 });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(getRoom("ABC234")).rejects.toMatchObject({ status: undefined });
  });
});
