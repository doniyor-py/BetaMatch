import { describe, expect, it } from "vitest";

import { tabTitle } from "./tabTitle";
import type { GameView } from "./types";

function view(changes: Partial<GameView> = {}): GameView {
  return {
    deck: "classic",
    cards: [],
    phase: "asking",
    your_turn: false,
    your_character: "hiro",
    they_chose: true,
    question: null,
    history: [],
    their_character: null,
    you_won: null,
    ...changes,
  };
}

describe("tabTitle", () => {
  it.each([
    ["no game yet", null, "BetaMatch"],
    ["choosing", view({ phase: "choosing", your_character: null }), "Pick your character · BetaMatch"],
    ["chosen, waiting", view({ phase: "choosing" }), "BetaMatch"],
    ["your turn", view({ your_turn: true }), "Your turn · BetaMatch"],
    ["their turn", view(), "BetaMatch"],
    ["a question for you", view({ phase: "answering", question: "Hat?" }), "Ben asked you · BetaMatch"],
    ["won", view({ phase: "over", you_won: true }), "You won! · BetaMatch"],
    ["lost", view({ phase: "over", you_won: false }), "Ben won · BetaMatch"],
  ])("%s", (_, game, title) => {
    expect(tabTitle(game, "Ben")).toBe(title);
  });
});
