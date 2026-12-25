import { describe, expect, it } from "vitest";

import { initialRoomState, MAX_THREAD_ITEMS, roomReducer, type RoomAction, type RoomState } from "./roomState";
import { HIRO, LENA, view } from "./test-helpers";

const game = view();
/** The same people, dealt again. */
const rematch = view({ cards: [LENA, HIRO], phase: "choosing", your_character: null });

const kinds = (state: RoomState) => state.thread.map((item) => item.kind);

describe("roomReducer", () => {
  it("says only once who won, also after a reconnect", () => {
    const over = { type: "game", ...game, phase: "over", you_won: true } as const;

    const state = roomReducer(roomReducer(initialRoomState, over), over);

    expect(kinds(state)).toEqual(["result"]);
  });

  it("replaces the player list on presence", () => {
    const players = [
      { name: "Ann", online: true, left: false },
      { name: "Ben", online: false, left: false },
    ];

    const state = roomReducer(initialRoomState, { type: "presence", players });

    expect(state.players).toEqual(players);
  });

  it("adds chat lines and keeps only the most recent ones", () => {
    let state = initialRoomState;
    for (let i = 0; i < MAX_THREAD_ITEMS + 5; i++) {
      state = roomReducer(state, { type: "chat", from: "Ann", seat: 0, text: `line ${i}` });
    }

    expect(state.thread).toHaveLength(MAX_THREAD_ITEMS);
    expect(state.thread.at(-1)).toEqual({
      id: MAX_THREAD_ITEMS + 5,
      kind: "chat",
      from: "Ann",
      seat: 0,
      text: `line ${MAX_THREAD_ITEMS + 4}`,
    });
  });

  it("puts answered questions in the thread once, between the chat around them", () => {
    const glasses = { you_asked: true, question: "Glasses?", answer: true, guess: null };
    let state = roomReducer(initialRoomState, { type: "game", ...game });
    state = roomReducer(state, { type: "chat", from: "Ann", seat: 0, text: "hmm" });
    state = roomReducer(state, { type: "game", ...game, history: [glasses] });
    // The same snapshot again, as after a reconnect, adds nothing.
    state = roomReducer(state, { type: "game", ...game, history: [glasses] });
    state = roomReducer(state, { type: "chat", from: "Ben", seat: 1, text: "nice" });

    expect(kinds(state)).toEqual(["chat", "question", "chat"]);
    expect(state.thread[1]).toMatchObject({ kind: "question", question: "Glasses?", answer: true });
  });

  it("marks the end of a game and the start of the next one", () => {
    const guess = { you_asked: true, question: "Is it Lena?", answer: true, guess: "lena" };
    let state = roomReducer(initialRoomState, { type: "game", ...game });
    state = roomReducer(state, { type: "game", ...game, phase: "over", you_won: true, history: [guess] });
    state = roomReducer(state, { type: "game", ...rematch });

    expect(kinds(state)).toEqual(["question", "result", "new_game"]);
    expect(state.thread[1]).toMatchObject({ kind: "result", you_won: true });
    expect(state.questionsShown).toBe(0);
  });

  it("says who won a game that ended while this player was away", () => {
    let state = roomReducer(initialRoomState, { type: "game", ...game });
    state = roomReducer(state, { type: "game", ...rematch, score: { you: 0, them: 1 } });

    expect(kinds(state)).toEqual(["result", "new_game"]);
    expect(state.thread[0]).toMatchObject({ you_won: false });
  });

  it("stores the latest game snapshot and clears a stale error", () => {
    const withError = roomReducer(initialRoomState, { type: "error", message: "It's not your turn" });

    const state = roomReducer(withError, { type: "game", ...game });

    expect(state.game).toMatchObject(game);
    expect(state.error).toBeNull();
  });

  it("shows an error until it's dismissed", () => {
    const state = roomReducer(initialRoomState, { type: "error", message: "It's not your turn" });

    expect(state.error).toBe("It's not your turn");
    expect(roomReducer(state, { type: "dismiss_error" }).error).toBeNull();
  });

  it("ignores message types it doesn't know", () => {
    const unknown = { type: "dance" } as unknown as RoomAction;

    expect(roomReducer(initialRoomState, unknown)).toBe(initialRoomState);
  });
});
