import { describe, expect, it } from "vitest";

import { person } from "./test-helpers";
import { ruledOut, stillPossible, suggestQuestions, traitOf } from "./traits";
import type { AnsweredQuestion, Person } from "./types";

const messi = person("Messi", {
  gender: "man",
  category: "sport",
  country: "Argentina",
  continent: "South America",
  about: "Argentine footballer",
  born: 1987,
});
const adele = person("Adele", {
  category: "music",
  country: "United Kingdom",
  continent: "Europe",
  about: "English singer-songwriter",
  born: 1988,
});
const caesar = person("Caesar", {
  gender: "man",
  category: "history",
  country: "Italy",
  continent: "Europe",
  about: "Roman general",
  born: -100,
  died: -44,
});
const CARDS = [messi, adele, caesar];

function answered(question: string, answer: boolean | null, guess: string | null = null): AnsweredQuestion {
  return { you_asked: true, question, answer, guess };
}

const names = (people: Person[]) => people.map((p) => p.name);

describe("traitOf", () => {
  it("is unsure whether an actor sings, or someone else from film and TV acts", () => {
    const star = person("Star", { category: "screen", about: "American actress" });
    const host = person("Host", { category: "screen", about: "American comedian" });

    expect(traitOf("Is she a singer?", [star])!.test(star)).toBeNull();
    expect(traitOf("Is she an actress?", [host])!.test(host)).toBeNull();
  });

  it.each([
    // The suggested questions, and the ways people type them.
    ["Is this person a woman?", [false, true, false]],
    ["is it a woman", [false, true, false]],
    ["Is she female?", [false, true, false]],
    ["Is your character a man?", [true, false, true]],
    ["Is this person alive today?", [true, true, false]],
    ["Are they still alive?", [true, true, false]],
    ["Is he dead?", [false, false, true]],
    ["Is this person from Europe?", [false, true, true]],
    ["Is it from the UK?", [false, true, false]],
    ["Is this person from the United Kingdom?", [false, true, false]],
    ["Is he from Argentina?", [true, false, false]],
    ["Is this person known for politics or history?", [false, false, true]],
    ["Was this person born before 1988?", [true, false, true]],
    ["Was she born after 1987?", [false, true, false]],
    ["Is he a footballer?", [true, false, false]],
    // A musician's card may not say that they sing or act as well.
    ["Is it a singer?", [false, true, false]],
    ["Is she an actress?", [null, null, false]],
  ])("%s", (question, answers) => {
    expect(CARDS.map(traitOf(question, CARDS)!.test)).toEqual(answers);
  });

  it.each([
    "Is it a woman or a man?",
    "Is it not a woman?",
    "Glasses?",
    "Is this person from Mars?",
    "Was he born before Messi?",
    "",
  ])("leaves “%s” to the players", (question) => {
    expect(traitOf(question, CARDS)).toBeNull();
  });

  it("is unsure about a woman or a man when the card doesn't say", () => {
    const sam = person("Sam", { gender: null });

    expect(traitOf("Is it a woman?", [sam])!.test(sam)).toBeNull();
    expect(traitOf("Is it a man?", [sam])!.test(sam)).toBeNull();
  });

  it("is unsure whether a football manager was a footballer", () => {
    const boss = person("Boss", { category: "sport", about: "Portuguese football manager" });

    expect(traitOf("Is he a footballer?", [boss])!.test(boss)).toBeNull();
  });
});

describe("suggestQuestions", () => {
  // Six painters from Ghana who differ only in the facts below.
  const people = [
    person("A", { gender: "man", country: "Mali" }),
    person("B", { gender: "man", country: "Mali" }),
    person("C", { gender: "man", died: 1999 }),
    person("D", { born: 1985 }),
    person("E", { born: 1985 }),
    person("F"),
  ];
  const ask = (history: AnsweredQuestion[] = [], up = people) =>
    suggestQuestions(up, history).map((trait) => trait.label);

  it("starts with the question that splits the faces best", () => {
    expect(ask()).toEqual(["A woman?", "From Mali?", "Born before 1960?", "Alive today?"]);
  });

  it("doesn't suggest what was already asked, however it was typed", () => {
    expect(ask([answered("is it a woman", null)])).not.toContain("A woman?");
  });

  it("may suggest what only the other player asked", () => {
    const theirs = { ...answered("Is this person a woman?", true), you_asked: false };

    expect(ask([theirs])).toContain("A woman?");
  });

  it("has nothing to suggest when all faces are alike", () => {
    expect(ask([], [person("A"), person("B")])).toEqual([]);
  });
});

describe("stillPossible", () => {
  it("puts all of this player's answers together", () => {
    const theirs = { ...answered("Is it a woman?", true), you_asked: false };
    const history = [answered("Is it an actor?", true), answered("messi?", false, "messi"), theirs];

    expect(names(stillPossible(CARDS, history))).toEqual(["Adele"]);
  });
});

describe("ruledOut", () => {
  it("is everyone the answer doesn't fit", () => {
    expect(names(ruledOut(answered("Is it a woman?", true), CARDS))).toEqual(["Messi", "Caesar"]);
    expect(names(ruledOut(answered("Is it a woman?", false), CARDS))).toEqual(["Adele"]);
  });

  it("keeps people whose card doesn't say", () => {
    expect(names(ruledOut(answered("Is it an actor?", true), CARDS))).toEqual(["Caesar"]);
  });

  it("is the person who was guessed wrong", () => {
    expect(names(ruledOut(answered("messi?", false, "messi"), CARDS))).toEqual(["Messi"]);
    expect(ruledOut(answered("messi?", true, "messi"), CARDS)).toEqual([]);
  });

  it("is nobody when the answer or the question says nothing", () => {
    expect(ruledOut(answered("Is it a woman?", null), CARDS)).toEqual([]);
    expect(ruledOut(answered("Is it funny?", true), CARDS)).toEqual([]);
  });
});
