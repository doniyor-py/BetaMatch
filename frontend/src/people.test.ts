import { describe, expect, it } from "vitest";

import { byGroup, groupOf, matches, plain, searchWords } from "./people";
import { person } from "./test-helpers";

describe("groups", () => {
  const ann = person("Ann");
  const ben = person("Ben", { country: "Uzbekistan", continent: "Asia" });
  const cat = person("Cat", { country: "Japan", continent: "Asia" });

  it("keeps Uzbekistan apart from the rest of Asia", () => {
    expect([ann, ben, cat].map(groupOf)).toEqual(["Africa", "Uzbekistan", "Asia"]);
  });

  it("lists only groups that have people, always in the same order", () => {
    expect(byGroup([ben, ann, cat])).toEqual([
      ["Asia", [cat]],
      ["Africa", [ann]],
      ["Uzbekistan", [ben]],
    ]);
  });
});

describe("plain", () => {
  it.each([
    ["Beyoncé", "beyonce"],
    ["Martin Ødegaard", "martin odegaard"],
    ["Shaquille O’Neal", "shaquille oneal"],
    ["Atatürk, İstanbul", "ataturk istanbul"],
    ["  Santos-Dumont ", "santos dumont"],
  ])("%s", (text, simple) => {
    expect(plain(text)).toBe(simple);
  });
});

describe("searching", () => {
  const find = (facts: Parameters<typeof person>[1], name: string, search: string) =>
    matches(searchWords(person(name, facts)), search);
  const messi = { country: "Argentina", continent: "South America", about: "Argentine footballer" };

  it.each(["messi", "Leo", "MESSI arg", "footb", "south america", "art"])("finds Messi by %s", (search) => {
    expect(find(messi, "Leo Messi", search)).toBe(true);
  });

  it("needs every word to match", () => {
    expect(find(messi, "Leo Messi", "messi japan")).toBe(false);
  });

  it("looks at the start of words, so short searches stay useful", () => {
    expect(find(messi, "Leo Messi", "ssi")).toBe(false);
  });

  it("knows other names for a country", () => {
    expect(find({ country: "United Kingdom" }, "Ann", "uk")).toBe(true);
  });

  it("doesn't mind where the spaces are", () => {
    expect(find({}, "MrBeast", "mr beast")).toBe(true);
    expect(find({}, "A. R. Rahman", "ar rahman")).toBe(true);
  });
});
