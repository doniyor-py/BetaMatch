import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { person, view } from "../test-helpers";
import type { GameView } from "../types";
import { Game } from "./Game";

const PEOPLE = [
  person("Jane Featherstonehaugh", { card_name: "Jane F." }),
  person("Cher", { country: "Armenia", continent: "Asia" }),
];

function renderGame(game: GameView) {
  const send = vi.fn();
  render(<Game code="ABC234" game={game} opponent="Ben" error={null} send={send} />);
  return send;
}

const board = () => within(screen.getByRole("list", { name: "Characters" }));
const face = (name: string) => board().getByRole("button", { name });
const facesOnBoard = () => board().queryAllByRole("button").map((card) => card.textContent);
const isDown = (name: string) => face(name).getAttribute("aria-pressed") === "true";
const click = (button: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name: button }));

describe("choosing a character", () => {
  const choosing = view({ phase: "choosing", your_turn: false, your_character: null });

  it("hides the one the player picks, once they confirm", () => {
    const send = renderGame(choosing);

    fireEvent.click(face("Lena"));
    expect(send).not.toHaveBeenCalled();
    click("Hide Lena");

    expect(send).toHaveBeenCalledWith({ type: "choose", character_id: "lena" });
  });

  it("says who someone is before the player commits to them", () => {
    renderGame(choosing);

    fireEvent.click(face("Lena"));

    expect(screen.getByRole("status").textContent).toBe(
      "LenaGhanaian painterBorn 1950 · Ghana, Africa · Art & books",
    );
  });

  it("can pick someone at random, still to be confirmed", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const send = renderGame(choosing);

    click("Surprise me");
    click("Hide Lena");

    expect(send).toHaveBeenCalledWith({ type: "choose", character_id: "lena" });
    vi.restoreAllMocks();
  });

  it("flips cards instead of picking once the player has chosen", () => {
    renderGame(view({ phase: "choosing", your_turn: false, they_chose: false }));

    fireEvent.click(face("Lena"));

    expect(isDown("Lena")).toBe(true);
    expect(screen.queryByRole("button", { name: "Hide Lena" })).toBeNull();
  });
});

describe("the board", () => {
  it("counts the faces still up", () => {
    renderGame(view({ your_turn: false }));

    fireEvent.click(face("Hiro"));

    expect(screen.getByText(/faces still up/).textContent).toBe("1 of 2 faces still up");
  });

  it("offers the last face still up as a guess", () => {
    const send = renderGame(view());

    fireEvent.click(face("Hiro"));
    click("Guess Lena");

    expect(send).toHaveBeenCalledWith({ type: "guess", character_id: "lena" });
  });

  it("says who someone is without flipping them, and offers what to do next", () => {
    const send = renderGame(view());

    click("Who is it?");
    fireEvent.click(face("Lena"));

    expect(screen.getByRole("status").textContent).toContain("Ghanaian painter");
    click("Flip down");
    expect(screen.getByRole("button", { name: "Put back up" })).toBeTruthy();
    click("Guess Lena");
    expect(send).toHaveBeenCalledWith({ type: "guess", character_id: "lena" });

    // Back to flipping.
    click("Flip");
    fireEvent.click(face("Hiro"));
    expect(isDown("Hiro")).toBe(true);
  });

  it("finds someone by name, country or job", () => {
    renderGame(view({ cards: PEOPLE }));
    const search = screen.getByRole("searchbox", { name: "Find someone on the board" });

    fireEvent.change(search, { target: { value: "armen" } });
    expect(facesOnBoard()).toEqual(["Cher"]);

    fireEvent.change(search, { target: { value: "nobody" } });
    expect(facesOnBoard()).toEqual([]);
    expect(screen.getByText("No faces to show here.")).toBeTruthy();
  });

  it("can hide the faces that are down", () => {
    renderGame(view());
    fireEvent.click(face("Hiro"));

    fireEvent.click(screen.getByRole("checkbox", { name: "Hide flipped" }));

    expect(facesOnBoard()).toEqual(["Lena"]);
  });

  it("shows the short card name on the board only, and the full name everywhere else", () => {
    const jane = "jane-featherstonehaugh";
    renderGame(
      view({ cards: PEOPLE, your_character: jane, phase: "over", their_character: jane, you_won: true }),
    );

    // The button is found by its aria-label, so that has the full name.
    expect(face("Jane Featherstonehaugh").textContent).toBe("Jane F.");
    // "You're hiding" and the reveal.
    expect(screen.getAllByText("Jane Featherstonehaugh")).toHaveLength(2);
    expect(screen.getAllByText("Jane F.")).toHaveLength(1);
  });

  it("marks who the other player was hiding at the end", () => {
    renderGame(view({ phase: "over", their_character: "lena", you_won: true }));

    expect(face("Lena").className).toBe("face revealed");
    expect(face("Hiro").className).toBe("face");
  });
});

describe("guessing", () => {
  it("guesses the picked card in guess mode", () => {
    const send = renderGame(view());

    click("Make a guess");
    fireEvent.click(face("Lena"));
    click("Guess Lena");

    expect(send).toHaveBeenCalledWith({ type: "guess", character_id: "lena" });
  });

  it("goes back to flipping when the player cancels", () => {
    renderGame(view());

    click("Make a guess");
    fireEvent.click(face("Lena"));
    click("Cancel");
    fireEvent.click(face("Lena"));

    expect(isDown("Lena")).toBe(true);
  });
});
