import { describe, expect, it } from "vitest";

import { byGroup, groupOf } from "./people";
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
