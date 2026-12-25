import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { EVERYONE } from "../choice";
import { person } from "../test-helpers";
import { PeopleDialog } from "./PeopleDialog";

const PEOPLE = [
  person("Ama", { fame: 5 }),
  person("Kofi", { fame: 50, category: "music", about: "Ghanaian singer" }),
  person("Chloé", { country: "France", continent: "Europe" }),
  person("Aziz", { country: "Uzbekistan", continent: "Asia", category: "music" }),
  ...Array.from({ length: 48 }, (_, i) =>
    person(`Extra ${i}`, { country: "Peru", continent: "South America", fame: 1 }),
  ),
];

function TestDialog({ start = EVERYONE }) {
  const [choice, setChoice] = useState(start);
  return <PeopleDialog people={PEOPLE} choice={choice} onChange={setChoice} onClose={() => {}} />;
}

const search = (text: string) =>
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } });
const shown = () =>
  screen.queryAllByRole<HTMLInputElement>("checkbox").map((box) => box.labels![0].textContent);
const status = () => screen.getByRole("status").textContent;

describe("PeopleDialog", () => {
  it("shows people by group, the best-known first", () => {
    render(<TestDialog />);

    const groups = screen.getAllByRole("heading", { level: 3 }).map((group) => group.textContent);
    expect(groups).toEqual(["Europe", "Africa", "South America", "Uzbekistan"]);
    expect(shown().slice(0, 3)).toEqual(["Chloé", "Kofi", "Ama"]);
  });

  it("leaves someone out, and puts them back in", () => {
    render(<TestDialog />);
    const kofi = screen.getByRole<HTMLInputElement>("checkbox", { name: "Kofi" });

    fireEvent.click(kofi);
    expect([kofi.checked, status()]).toEqual([false, "51 in the game"]);

    fireEvent.click(kofi);
    expect([kofi.checked, status()]).toEqual([true, "52 in the game"]);
  });

  it("counts everyone on the list when that is only the best-known people", () => {
    render(<TestDialog start={{ ...EVERYONE, bestKnownOnly: true }} />);

    expect(status()).toBe(`${PEOPLE.length} in the game`);
  });

  it("closes on Escape in the empty search box, but not while there's text to clear", () => {
    render(<TestDialog />);
    const box = screen.getByRole("searchbox");
    const dialog = screen.getByRole<HTMLDialogElement>("dialog");
    fireEvent.change(box, { target: { value: "le" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(dialog.open).toBe(true);

    fireEvent.change(box, { target: { value: "" } });
    fireEvent.keyDown(box, { key: "Escape" });

    expect(dialog.open).toBe(false);
  });

  it("finds people by name, country or job, however it's typed", () => {
    render(<TestDialog />);

    search("chloe");
    expect(shown()).toEqual(["Chloé"]);
    search("GHANA sing");
    expect(shown()).toEqual(["Kofi"]);
    search("zzz");
    expect(screen.getByText("Nobody like that in the deck.")).toBeTruthy();
  });

  it("filters by what people are known for", () => {
    render(<TestDialog />);

    fireEvent.click(screen.getByRole("button", { name: "Music" }));
    expect(shown()).toEqual(["Kofi", "Aziz"]);

    fireEvent.click(screen.getByRole("button", { name: "Music" }));
    expect(shown()).toHaveLength(PEOPLE.length);
  });

  it("adds or removes everyone the search found, and nobody else", () => {
    render(<TestDialog />);

    search("peru");
    fireEvent.click(screen.getByRole("button", { name: "Remove 48" }));
    expect(status()).toBe("4 in the game · 46 more needed");

    search("extra 1");
    fireEvent.click(screen.getByRole("button", { name: "Add 11" }));
    expect(status()).toBe("15 in the game · 35 more needed"); // 1 and 10 to 19
  });
});
