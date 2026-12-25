import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { view } from "../test-helpers";
import type { GameView } from "../types";
import { TurnPanel } from "./TurnPanel";

function renderPanel(game: GameView, opponentLeft = false) {
  const send = vi.fn();
  const onSurprise = vi.fn();
  const onStartGuess = vi.fn();
  render(
    <TurnPanel
      game={game}
      opponent="Ben"
      opponentLeft={opponentLeft}
      send={send}
      flipOffer={<button>Flip them down</button>}
      onSurprise={onSurprise}
      onStartGuess={onStartGuess}
    />,
  );
  return { send, onSurprise, onStartGuess };
}

const hiding = () => screen.getByText("You're hiding").nextElementSibling?.textContent;

describe("TurnPanel", () => {
  it.each([
    ["lights up when it's this player's move", view(), "card turn to-move"],
    ["doesn't while the other player has to answer", view({ phase: "answering", question: "Hat?" }), "card turn"],
    ["shows a win", view({ phase: "over", you_won: true }), "card turn won"],
    ["shows a loss", view({ phase: "over", you_won: false }), "card turn lost"],
  ])("%s", (_, game, className) => {
    renderPanel(game);

    expect(screen.getByRole("heading").closest("section")?.className).toBe(className);
  });

  it("has no moves to offer once the other player has left", () => {
    renderPanel(view(), true);

    const heading = screen.getByRole("heading", { name: "This game has stopped" });
    expect(heading.closest("section")?.className).toBe("card turn");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("still shows how the game ended, but not another one, without the other player", () => {
    renderPanel(view({ phase: "over", you_won: true }), true);

    expect(screen.getByRole("heading").textContent).toBe("You won!");
    expect(screen.queryByRole("button", { name: "Play again" })).toBeNull();
  });

  it("asks the player to pick a character when the game starts", () => {
    renderPanel(view({ phase: "choosing", your_turn: false, your_character: null, they_chose: true }));

    expect(screen.getByRole("heading").textContent).toBe("Pick your character");
    expect(screen.getByText(/Ben has already picked theirs/)).toBeTruthy();
    expect(screen.queryByText("You're hiding")).toBeNull();
  });

  it("can pick a character for a player who can't decide", () => {
    const { onSurprise } = renderPanel(
      view({ phase: "choosing", your_turn: false, your_character: null }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));

    expect(onSurprise).toHaveBeenCalledOnce();
  });

  it("waits for the other player once this one has picked", () => {
    renderPanel(view({ phase: "choosing", your_turn: false, they_chose: false }));

    expect(screen.getByRole("heading").textContent).toBe("Waiting for Ben to pick…");
    expect(hiding()).toContain("Hiro");
  });

  it("tells the player who they're hiding, with everything on the card", () => {
    renderPanel(view());

    expect(hiding()).toBe("HiroGhanaian painterBorn 1950 · Japan, Asia · Art & books");
  });

  it("tells the asker what the answer was", () => {
    const glasses = { you_asked: true, question: "Glasses?", answer: true, guess: null };
    renderPanel(view({ your_turn: false, history: [glasses] }));

    expect(screen.getByText(/Ben answered/).textContent).toBe("Ben answered Yes to “Glasses?”");
    expect(screen.getByRole("button", { name: "Flip them down" })).toBeTruthy();
  });

  it("tells the asker when the other player wasn't sure", () => {
    const rich = { you_asked: true, question: "Rich?", answer: null, guess: null };
    renderPanel(view({ your_turn: false, history: [rich] }));

    expect(screen.getByText(/Ben answered/).textContent).toBe("Ben answered Not sure to “Rich?”");
  });

  it("says when the other player's guess was wrong", () => {
    const guess = { you_asked: false, question: "Is it Oskar?", answer: false, guess: "oskar" };
    renderPanel(view({ your_turn: true, history: [guess] }));

    expect(screen.getByText(/was wrong/).textContent).toBe("Ben's guess “Is it Oskar?” was wrong.");
  });

  it("tells the player whose turn it is", () => {
    renderPanel(view({ your_turn: false }));

    expect(screen.getByRole("heading").textContent).toBe("Ben's turn");
  });

  it.each([
    ["Yes", true],
    ["No", false],
    ["Not sure", null],
  ])("lets the other player answer %s", (button, answer) => {
    const { send } = renderPanel(view({ phase: "answering", your_turn: false, question: "Glasses?" }));

    expect(screen.getByText("“Glasses?”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: button }));

    expect(send).toHaveBeenCalledWith({ type: "answer", answer });
  });

  it.each([
    ["Is she from Asia?", "Hiro's card says yes."],
    ["Is this person a woman?", "Hiro's card says no."],
    ["Are they nice?", null],
  ])("looks up the answer to %s on the card", (question, hint) => {
    renderPanel(view({ phase: "answering", your_turn: false, question }));

    expect(screen.queryByText(/card says/)?.textContent ?? null).toBe(hint);
  });

  it("makes the asker wait for the answer", () => {
    renderPanel(view({ phase: "answering", your_turn: true, question: "Glasses?" }));

    expect(screen.getByRole("heading").textContent).toBe("Waiting for Ben to answer…");
    expect(screen.queryByRole("button", { name: "Yes" })).toBeNull();
  });

  it.each([
    ["hiro", "Lena"],
    ["lena", "Hiro"],
  ])("suggests a name from this game, but not your own (hiding %s)", (mine, suggested) => {
    renderPanel(view({ your_character: mine }));

    expect(screen.getByText(/To guess, ask/).textContent).toContain(`“Is it ${suggested}?”`);
  });

  it("starts guess mode when asked to", () => {
    const { onStartGuess } = renderPanel(view());

    fireEvent.click(screen.getByRole("button", { name: "Make a guess" }));

    expect(onStartGuess).toHaveBeenCalledOnce();
  });

  it("announces a win", () => {
    renderPanel(view({ phase: "over", their_character: "lena", you_won: true }));

    expect(screen.getByRole("heading").textContent).toBe("You won!");
    expect(screen.getByText(/You guessed it/).textContent).toBe(
      "You guessed it: Ben was hiding Lena, Ghanaian painter.",
    );
  });

  it("reveals the other character at the end and offers a rematch", () => {
    const { send } = renderPanel(
      view({ phase: "over", your_turn: false, their_character: "lena", you_won: false }),
    );

    expect(screen.getByRole("heading").textContent).toBe("Ben won!");
    expect(screen.getByText(/Ben guessed your character first/).textContent).toContain("Lena");
    fireEvent.click(screen.getByRole("button", { name: "Play again" }));

    expect(send).toHaveBeenCalledWith({ type: "rematch" });
  });
});
