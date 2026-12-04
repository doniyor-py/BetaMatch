import { describe, expect, it } from "vitest";

import { initialRoomState, MAX_CHAT_LINES, roomReducer, type RoomAction } from "./roomState";
import type { GameView } from "./types";

const game: GameView = {
  phase: "asking",
  your_turn: true,
  your_character: "hiro",
  they_chose: true,
  question: null,
  history: [],
  their_character: null,
  you_won: null,
};

describe("roomReducer", () => {
  it("replaces the player list on presence", () => {
    const players = [
      { name: "Ann", online: true },
      { name: "Ben", online: false },
    ];

    const state = roomReducer(initialRoomState, { type: "presence", players });

    expect(state.players).toEqual(players);
  });

  it("adds chat lines and keeps only the most recent ones", () => {
    let state = initialRoomState;
    for (let i = 0; i < MAX_CHAT_LINES + 5; i++) {
      state = roomReducer(state, { type: "chat", from: "Ann", text: `line ${i}` });
    }

    expect(state.chat).toHaveLength(MAX_CHAT_LINES);
    expect(state.chat.at(-1)).toEqual({
      id: MAX_CHAT_LINES + 5,
      from: "Ann",
      text: `line ${MAX_CHAT_LINES + 4}`,
    });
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
