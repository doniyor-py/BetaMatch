import { describe, expect, it } from "vitest";

import { bestKnown, chosenPeople, EVERYONE, include, loadChoice, saveChoice } from "./choice";
import { person } from "./test-helpers";

const [ann, ben, cat] = [person("Ann"), person("Ben"), person("Cat")];

describe("the saved choice", () => {
  it("comes back the next time", () => {
    const choice = { without: new Set(["ann"]), bestKnownOnly: true, cards: 75 };

    saveChoice(choice);

    expect(loadChoice()).toEqual(choice);
  });

  it.each([
    ["nothing saved", null],
    ["broken JSON", "{oops"],
    ["something else", '{"without": 5}'],
    ["a board size that isn't offered", '{"cards": 24}'],
  ])("is everyone with %s", (_, saved) => {
    if (saved) localStorage.setItem("betamatch.choice", saved);

    expect(loadChoice()).toEqual(EVERYONE);
  });
});

describe("include", () => {
  it("leaves people out and takes them back in", () => {
    const some = include(EVERYONE, [ann, ben], false);
    expect([...some.without]).toEqual(["ann", "ben"]);

    expect([...include(some, [ben, cat], true).without]).toEqual(["ann"]);
    // The old choice is untouched, so React notices the change.
    expect(EVERYONE.without.size).toBe(0);
  });
});

describe("bestKnown", () => {
  it("keeps the better-known half of every group", () => {
    const stars = [person("Star", { fame: 99 }), person("Sun", { fame: 98 })];
    const local = person("Local hero", { fame: 5, country: "Uzbekistan", continent: "Asia" });

    // Ann, Ben and the two stars are from Africa; the local hero is alone.
    expect(bestKnown([ann, stars[0], local, ben, stars[1]])).toEqual([stars[0], local, stars[1]]);
  });
});

describe("chosenPeople", () => {
  const people = [person("Star", { fame: 99 }), person("Sun", { fame: 98 }), ann, ben];

  it("is everyone unless the host says otherwise", () => {
    expect(chosenPeople(people, EVERYONE)).toEqual(people);
  });

  it("leaves out whom the host left out, and the lesser-known if asked to", () => {
    const choice = { ...EVERYONE, without: new Set(["star", "someone-long-gone"]) };

    expect(chosenPeople(people, choice).map((p) => p.name)).toEqual(["Sun", "Ann", "Ben"]);
    expect(chosenPeople(people, { ...choice, bestKnownOnly: true }).map((p) => p.name)).toEqual(["Sun"]);
  });
});
