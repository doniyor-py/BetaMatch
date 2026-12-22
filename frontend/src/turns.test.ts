import { describe, expect, it } from "vitest";

import { view } from "./test-helpers";
import { toMove } from "./turns";
import type { GameView } from "./types";

describe("toMove", () => {
  it.each<[string, Partial<GameView>, string[]]>([
    ["both, until one has chosen", { phase: "choosing", your_character: null, they_chose: false }, ["you", "them"]],
    ["them, when only they still have to choose", { phase: "choosing", they_chose: false }, ["them"]],
    ["you, when only you still have to choose", { phase: "choosing", your_character: null }, ["you"]],
    ["you, to ask something", {}, ["you"]],
    ["them, to ask something", { your_turn: false }, ["them"]],
    ["them, to answer you", { phase: "answering", question: "Hat?" }, ["them"]],
    ["you, to answer them", { phase: "answering", question: "Hat?", your_turn: false }, ["you"]],
    ["nobody, once it's over", { phase: "over", you_won: true }, []],
  ])("%s", (_, changes, expected) => {
    const moves = toMove(view(changes));
    expect(Object.entries(moves).flatMap(([who, moving]) => (moving ? who : []))).toEqual(expected);
  });
});
