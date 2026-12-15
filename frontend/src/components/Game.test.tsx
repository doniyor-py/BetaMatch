import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Character, GameView } from "../types";
import { Game } from "./Game";

const characters: Character[] = [
  { id: "hiro", name: "Hiro", hair: "black", glasses: true, hat: true, beard: false },
  { id: "lena", name: "Lena", hair: "blond", glasses: true, hat: false, beard: false },
];

function view(changes: Partial<GameView> = {}): GameView {
  return {
    deck: "classic",
    cards: characters,
    phase: "asking",
    your_turn: true,
    your_character: "hiro",
    they_chose: true,
    question: null,
    history: [],
    their_character: null,
    you_won: null,
    ...changes,
  };
}

function renderGame(game: GameView) {
  const send = vi.fn();
  render(
    <Game code="ABC234" game={game} characters={characters} opponent="Ben" error={null} send={send} />,
  );
  return send;
}

const face = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}:`) });

describe("Game", () => {
  it("hides the character the player picks, once they confirm", () => {
    const send = renderGame(view({ phase: "choosing", your_turn: false, your_character: null }));

    fireEvent.click(face("Lena"));
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hide Lena" }));

    expect(send).toHaveBeenCalledWith({ type: "choose", character_id: "lena" });
  });

  it("flips cards instead of picking once the player has chosen", () => {
    renderGame(view({ phase: "choosing", your_turn: false, they_chose: false }));

    fireEvent.click(face("Lena"));

    expect(face("Lena").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: "Hide Lena" })).toBeNull();
  });

  it("counts the faces still up", () => {
    renderGame(view({ your_turn: false }));

    fireEvent.click(face("Hiro"));

    expect(screen.getByText(/faces still up/).textContent).toMatch(/^1 of 2 faces still up/);
  });

  it("offers the last face still up as a guess", () => {
    const send = renderGame(view());

    fireEvent.click(face("Hiro"));
    fireEvent.click(screen.getByRole("button", { name: "Guess Lena" }));

    expect(send).toHaveBeenCalledWith({ type: "guess", character_id: "lena" });
  });

  it("guesses the picked card in guess mode", () => {
    const send = renderGame(view());

    fireEvent.click(screen.getByRole("button", { name: "Make a guess" }));
    fireEvent.click(face("Lena"));
    fireEvent.click(screen.getByRole("button", { name: "Guess Lena" }));

    expect(send).toHaveBeenCalledWith({ type: "guess", character_id: "lena" });
  });
});
