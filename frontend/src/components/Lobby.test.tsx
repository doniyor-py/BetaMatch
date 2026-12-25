import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { person } from "../test-helpers";
import type { Person, RoomInfo } from "../types";
import { Lobby } from "./Lobby";

/** `count` people from one place, the most famous first. */
function peopleFrom(country: string, continent: string, count: number): Person[] {
  return Array.from({ length: count }, (_, i) =>
    person(`${country} ${i + 1}`, { country, continent, fame: 100 - i }),
  );
}

// 40 + 30 + 20: enough for a game with any two of the three groups.
const PEOPLE = [
  ...peopleFrom("Ghana", "Africa", 40),
  ...peopleFrom("Japan", "Asia", 30),
  ...peopleFrom("Uzbekistan", "Asia", 20),
];
const ROOM: RoomInfo = { code: "ABC234", players: ["Ben"], is_full: false, cards: 75 };

/** What the server answers, by "METHOD path". A number is an error status. */
let server: Record<string, unknown>;
const fetchMock = vi.fn((path: string, init?: RequestInit) => {
  const answer = server[`${init?.method ?? "GET"} ${path}`] ?? 404;
  return Promise.resolve(
    typeof answer === "number"
      ? new Response("{}", { status: answer })
      : new Response(JSON.stringify(answer)),
  );
});

const requested = () => fetchMock.mock.calls.map(([path]) => path);

beforeEach(() => {
  server = {
    "GET /people": PEOPLE,
    "POST /rooms": { code: "ABC234", player_id: "p1" },
    "GET /rooms/ABC234": ROOM,
    "POST /rooms/ABC234/join": { code: "ABC234", player_id: "p2" },
  };
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockClear();
});

function renderLobby(invitedTo = "") {
  const onEnter = vi.fn();
  render(<Lobby invitedTo={invitedTo} notice={null} onEnter={onEnter} />);
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ann" } });
  return onEnter;
}

/** A host's lobby, once the people have arrived. */
async function renderHostLobby() {
  const onEnter = renderLobby();
  await screen.findByRole("switch", { name: /Uzbekistan/ });
  return onEnter;
}

/** Click a button, wait for the lobby to enter the room, and return what was posted. */
async function postedBy(button: string, onEnter: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole("button", { name: button }));
  await waitFor(() => expect(onEnter).toHaveBeenCalledOnce());
  const [path, init] = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
  return { path, body: JSON.parse(String(init!.body)) };
}

const continent = (name: string) =>
  screen.getByRole<HTMLInputElement>("checkbox", { name: new RegExp(`^${name}`) });
const uzbekistan = () => screen.getByRole<HTMLInputElement>("switch", { name: /Uzbekistan/ });
const bestKnownOnly = () => screen.getByRole<HTMLInputElement>("switch", { name: /Best-known/ });
const createButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Create a room" });
const peopleCount = () => screen.getByText(/famous people$/).textContent;

describe("a host choosing people", () => {
  it("plays with everyone on a board of 50 unless they say otherwise", async () => {
    const onEnter = await renderHostLobby();

    expect(peopleCount()).toBe("90 famous people");
    expect(await postedBy("Create a room", onEnter)).toEqual({
      path: "/rooms",
      body: { name: "Ann", cards: 50 },
    });
  });

  it("leaves people from Uzbekistan out with one switch, but not the rest of Asia", async () => {
    const onEnter = await renderHostLobby();

    fireEvent.click(uzbekistan());

    expect(uzbekistan().checked).toBe(false);
    expect(continent("Asia").checked).toBe(true);
    const { body } = await postedBy("Create a room", onEnter);
    expect(body.people).toHaveLength(70);
    expect(body.people.filter((id: string) => id.startsWith("uzbekistan"))).toEqual([]);

    fireEvent.click(uzbekistan());
    expect(peopleCount()).toBe("90 famous people");
  });

  it("leaves out a whole continent", async () => {
    const onEnter = await renderHostLobby();

    fireEvent.click(continent("Asia"));

    expect(uzbekistan().checked).toBe(true);
    const { body } = await postedBy("Create a room", onEnter);
    expect(body.people).toHaveLength(60);
    expect(body.people.filter((id: string) => id.startsWith("japan"))).toEqual([]);
  });

  it("needs at least 50 people", async () => {
    await renderHostLobby();

    fireEvent.click(continent("Africa"));
    expect(createButton().disabled).toBe(false);
    fireEvent.click(uzbekistan());

    expect(createButton().disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("20 more to go");
  });

  it("can play with the best-known half of every group", async () => {
    server["GET /people"] = [...PEOPLE, ...peopleFrom("France", "Europe", 60)];
    const onEnter = await renderHostLobby();

    fireEvent.click(bestKnownOnly());

    const { body } = await postedBy("Create a room", onEnter);
    expect(body.people).toHaveLength(20 + 15 + 10 + 30);
    expect(body.people).toContain("ghana-20");
    expect(body.people).not.toContain("ghana-21");
  });

  it("chooses people one by one", async () => {
    const onEnter = await renderHostLobby();

    fireEvent.click(screen.getByRole("button", { name: "Choose one by one" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("checkbox", { name: "Ghana 7" }));
    fireEvent.click(dialog.getByRole("button", { name: "Done" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    // Neither all of Africa nor none of it.
    expect(continent("Africa").indeterminate).toBe(true);
    expect(continent("Africa").labels![0].textContent).toBe("Africa 39 of 40");
    const { body } = await postedBy("Create a room", onEnter);
    expect(body.people).toHaveLength(89);
    expect(body.people).not.toContain("ghana-7");
  });

  it("doesn't create the room when they press Enter while searching", async () => {
    await renderHostLobby();
    fireEvent.click(screen.getByRole("button", { name: "Choose one by one" }));

    // Enter submits the form a box belongs to, so this one has to be on its own.
    expect(screen.getByRole<HTMLInputElement>("searchbox").form).toBeNull();
  });

  it("brings a whole continent back with one click after leaving some out", async () => {
    await renderHostLobby();
    fireEvent.click(screen.getByRole("button", { name: "Choose one by one" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Ghana 7" }));

    fireEvent.click(continent("Africa"));

    expect(continent("Africa").checked).toBe(true);
    expect(continent("Africa").indeterminate).toBe(false);
  });

  it("chooses a bigger board, and says so when there are fewer people than that", async () => {
    const onEnter = await renderHostLobby();

    fireEvent.click(screen.getByRole("radio", { name: "75" }));
    expect(screen.queryByText(/the board will have/)).toBeNull();
    fireEvent.click(uzbekistan());
    expect(screen.getByText(/the board will have 70 faces/)).toBeTruthy();

    expect((await postedBy("Create a room", onEnter)).body.cards).toBe(75);
  });

  it("remembers the name and the choice for next time", async () => {
    const onEnter = await renderHostLobby();
    fireEvent.click(uzbekistan());
    await postedBy("Create a room", onEnter);

    render(<Lobby invitedTo="" notice={null} onEnter={vi.fn()} />);

    await waitFor(() => expect(screen.getAllByRole("switch")).toHaveLength(4));
    const names = screen.getAllByLabelText<HTMLInputElement>("Your name");
    expect(names.at(-1)!.value).toBe("Ann");
    const switches = screen.getAllByRole<HTMLInputElement>("switch", { name: /Uzbekistan/ });
    expect(switches.at(-1)!.checked).toBe(false);
  });

  it("plays with everyone when the list doesn't load, and can try again", async () => {
    server["GET /people"] = 500;
    renderLobby();
    expect(createButton().disabled).toBe(true); // still loading

    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(createButton().disabled).toBe(false);

    server["GET /people"] = PEOPLE;
    fireEvent.click(retry);
    expect(await screen.findByRole("switch", { name: /Uzbekistan/ })).toBeTruthy();
  });

  it("asks for a name first", async () => {
    await renderHostLobby();
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "  " } });

    fireEvent.click(createButton());

    expect(screen.getByRole("alert").textContent).toBe("Enter your name first.");
  });
});

describe("a player with a room code", () => {
  it("doesn't create a room as well when they join with Enter", async () => {
    await renderHostLobby();

    // Without preventDefault the browser submits the form, which creates a room.
    expect(fireEvent.keyDown(codeBox(), { key: "Enter" })).toBe(false);
    expect(screen.getByRole("alert").textContent).toBe("Room codes have 6 characters.");
  });

  const codeBox = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Room code" });

  it("can paste it with spaces and in small letters", async () => {
    const onEnter = await renderHostLobby();

    fireEvent.change(codeBox(), { target: { value: " abc 234 " } });

    expect(codeBox().value).toBe("ABC234");
    expect((await postedBy("Join", onEnter)).path).toBe("/rooms/ABC234/join");
  });

  it("joins once, however often they press Enter", async () => {
    const onEnter = await renderHostLobby();
    fireEvent.change(codeBox(), { target: { value: "ABC234" } });

    fireEvent.keyDown(codeBox(), { key: "Enter" });
    fireEvent.keyDown(codeBox(), { key: "Enter" });

    await waitFor(() => expect(onEnter).toHaveBeenCalled());
    expect(fetchMock.mock.calls.filter(([path]) => path.endsWith("/join"))).toHaveLength(1);
  });
});

describe("an invited player", () => {
  it("is told why joining failed, and can try again", async () => {
    server["POST /rooms/ABC234/join"] = 409;
    renderLobby("ABC234");
    const join = await screen.findByRole<HTMLButtonElement>("button", { name: "Join the game" });

    fireEvent.click(join);

    expect((await screen.findByRole("alert")).textContent).toBe("That room already has two players.");
    expect(join.disabled).toBe(false);
  });

  it("sees who invited them and only has to give a name", async () => {
    const onEnter = renderLobby("ABC234");

    expect(await screen.findByText(/invited you/)).toHaveProperty(
      "textContent",
      "Ben invited you to a game with 75 famous faces.",
    );
    expect(screen.queryByRole("switch")).toBeNull();
    expect(await postedBy("Join the game", onEnter)).toEqual({
      path: "/rooms/ABC234/join",
      body: { name: "Ann" },
    });
    expect(requested()).not.toContain("/people");
  });

  it("can start their own room instead", async () => {
    renderLobby("ABC234");

    fireEvent.click(screen.getByRole("button", { name: "Start my own room instead" }));

    expect(await screen.findByRole("switch", { name: /Uzbekistan/ })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Your name").value).toBe("Ann");
  });

  it.each([
    ["no room ABC234", 404],
    ["already has two players", { ...ROOM, is_full: true }],
  ])("is told when the room %s, and can start one", async (reason, answer) => {
    server["GET /rooms/ABC234"] = answer;
    renderLobby("ABC234");

    expect((await screen.findByText(/Ask your friend/)).textContent).toContain(reason);
    expect(screen.queryByRole("button", { name: "Join the game" })).toBeNull();
    expect(createButton()).toBeTruthy();
  });

  it("can still try to join when the room couldn't be looked up", async () => {
    server["GET /rooms/ABC234"] = 500;
    const onEnter = renderLobby("ABC234");

    expect((await postedBy("Join the game", onEnter)).path).toBe("/rooms/ABC234/join");
  });
});

describe("a player who is back in the lobby", () => {
  it("is told why", async () => {
    render(<Lobby invitedTo="" notice="That room has closed." onEnter={vi.fn()} />);

    expect(screen.getByText("That room has closed.")).toBeTruthy();
    await screen.findByRole("switch", { name: /Uzbekistan/ });
  });
});

describe("a player who closed the tab", () => {
  it("is told whose game it was, also when they were the one who joined", async () => {
    localStorage.setItem(
      "betamatch.last-seat",
      JSON.stringify({ code: "ABC234", playerId: "p2", seat: 1, tab: "closed" }),
    );
    server["GET /rooms/ABC234"] = { ...ROOM, players: ["Ann", "Ben"], is_full: true };
    renderLobby();

    expect(await screen.findByText("Your game with Ann is still going.")).toBeTruthy();
  });

  const seat = { code: "ABC234", playerId: "p1", seat: 0 };

  beforeEach(() => {
    localStorage.setItem("betamatch.last-seat", JSON.stringify({ ...seat, tab: "closed" }));
  });

  it("can go back to a game that is still going", async () => {
    server["GET /rooms/ABC234"] = { ...ROOM, players: ["Ann", "Ben"], is_full: true };
    const onEnter = renderLobby();

    fireEvent.click(await screen.findByRole("button", { name: "Go back to it" }));

    expect(screen.getByText("Your game with Ben is still going.")).toBeTruthy();
    expect(onEnter).toHaveBeenCalledWith(seat);
  });

  it("isn't told that the room is full when they're one of the two", async () => {
    server["GET /rooms/ABC234"] = { ...ROOM, players: ["Ann", "Ben"], is_full: true };
    renderLobby("ABC234");

    expect(await screen.findByRole("button", { name: "Go back to it" })).toBeTruthy();
    expect(createButton()).toBeTruthy();
    expect(screen.queryByText(/already has two players/)).toBeNull();
  });

  it("is sent back to their own room by the link they made for a friend", async () => {
    server["GET /rooms/ABC234"] = { ...ROOM, players: ["Ann"] };
    renderLobby("ABC234");

    expect(await screen.findByText(/This link is for your friend/)).toBeTruthy();
    expect(screen.queryByText(/invited you/)).toBeNull();
    expect((await screen.findByRole("button", { name: "Go back to it" })).className).toBe("primary");
    expect(screen.getByRole("button", { name: "Join as a second player" }).className).toBe("");
  });

  it("isn't sent to a room that has closed", async () => {
    server["GET /rooms/ABC234"] = 404;
    await renderHostLobby();

    await waitFor(() => expect(requested()).toContain("/rooms/ABC234"));
    expect(screen.queryByRole("button", { name: "Go back to it" })).toBeNull();
  });

  it("isn't offered their old room when they were invited to another", async () => {
    server["GET /rooms/NEW234"] = { ...ROOM, code: "NEW234" };
    renderLobby("NEW234");

    await screen.findByText(/invited you/);
    expect(requested()).not.toContain("/rooms/ABC234");
  });
});
