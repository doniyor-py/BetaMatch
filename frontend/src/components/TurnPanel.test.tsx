import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Character, GameView } from "../types";
import { TurnPanel } from "./TurnPanel";

const hiro: Character = { id: "hiro", name: "Hiro", hair: "black", glasses: true, hat: true, beard: false };
const lena: Character = { id: "lena", name: "Lena", hair: "blond", glasses: true, hat: false, beard: false };
const characters = new Map([hiro, lena].map((character) => [character.id, character]));

/** The view of a player hiding Hiro, with whatever this test changes. */
function view(changes: Partial<GameView> = {}): GameView {
  return {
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

function renderPanel(game: GameView) {
  const send = vi.fn();
  const onStartGuess = vi.fn();
  render(
    <TurnPanel
      game={game}
      opponent="Ben"
      characters={characters}
      send={send}
      onStartGuess={onStartGuess}
    />,
  );
  return { send, onStartGuess };
}

describe("TurnPanel", () => {
  it("asks the player to pick a character when the game starts", () => {
    renderPanel(view({ phase: "choosing", your_turn: false, your_character: null, they_chose: true }));

    expect(screen.getByRole("heading").textContent).toBe("Pick your character");
    expect(screen.getByText(/Ben has already picked theirs/)).toBeTruthy();
    expect(screen.queryByText("You're hiding")).toBeNull();
  });

  it("waits for the other player once this one has picked", () => {
    renderPanel(view({ phase: "choosing", your_turn: false, they_chose: false }));

    expect(screen.getByRole("heading").textContent).toBe("Waiting for Ben to pick…");
    expect(screen.getByText("You're hiding").nextElementSibling?.textContent).toBe("Hiro");
  });

  it("shows the player the character they're hiding", () => {
    renderPanel(view());

    expect(screen.getByText("You're hiding").nextElementSibling?.textContent).toBe("Hiro");
  });

  it("sends the current player's question", () => {
    const { send } = renderPanel(view({ your_turn: true }));

    fireEvent.change(screen.getByLabelText("Your question"), {
      target: { value: "  Glasses?  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(send).toHaveBeenCalledWith({ type: "ask", text: "Glasses?" });
  });

  it("doesn't offer to ask on the other player's turn", () => {
    renderPanel(view({ your_turn: false }));

    expect(screen.queryByLabelText("Your question")).toBeNull();
    expect(screen.getByRole("heading").textContent).toBe("Ben's turn");
  });

  it("lets the other player answer yes or no", () => {
    const { send } = renderPanel(view({ phase: "answering", your_turn: false, question: "Glasses?" }));

    expect(screen.getByText("“Glasses?”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "No" }));

    expect(send).toHaveBeenCalledWith({ type: "answer", answer: false });
  });

  it("makes the asker wait for the answer", () => {
    renderPanel(view({ phase: "answering", your_turn: true, question: "Glasses?" }));

    expect(screen.getByRole("heading").textContent).toBe("Waiting for Ben to answer…");
    expect(screen.queryByRole("button", { name: "Yes" })).toBeNull();
  });

  it("starts guess mode when asked to", () => {
    const { onStartGuess } = renderPanel(view());

    fireEvent.click(screen.getByRole("button", { name: "Make a guess" }));

    expect(onStartGuess).toHaveBeenCalledOnce();
  });

  it("reveals the other character at the end and offers a rematch", () => {
    const { send } = renderPanel(
      view({ phase: "over", your_turn: false, their_character: "lena", you_won: false }),
    );

    expect(screen.getByRole("heading").textContent).toBe("Ben won.");
    expect(screen.getByText("Lena")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Play again" }));

    expect(send).toHaveBeenCalledWith({ type: "rematch" });
  });
});
