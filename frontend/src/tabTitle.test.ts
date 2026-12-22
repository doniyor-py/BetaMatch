import { describe, expect, it } from "vitest";

import { tabTitle } from "./tabTitle";
import { view } from "./test-helpers";

describe("tabTitle", () => {
  it.each([
    ["no game yet", null, "BetaMatch"],
    ["choosing", view({ phase: "choosing", your_character: null }), "Pick your character · BetaMatch"],
    ["chosen, waiting", view({ phase: "choosing" }), "BetaMatch"],
    ["your turn", view(), "Your turn · BetaMatch"],
    ["their turn", view({ your_turn: false }), "BetaMatch"],
    ["a question for you", view({ phase: "answering", your_turn: false, question: "Hat?" }), "Ben asked you · BetaMatch"],
    ["won", view({ phase: "over", you_won: true }), "You won! · BetaMatch"],
    ["lost", view({ phase: "over", you_won: false }), "Ben won · BetaMatch"],
  ])("%s", (_, game, title) => {
    expect(tabTitle(game, "Ben")).toBe(title);
  });
});
