import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HIRO, LENA, person, view } from "../test-helpers";
import type { AnsweredQuestion, GameView } from "../types";
import { useFlippedCards } from "../useFlippedCards";
import { Game } from "./Game";

const PEOPLE = [
  person("Jane Featherstonehaugh", { card_name: "Jane F." }),
  person("Cher", { country: "Armenia", continent: "Asia" }),
];

function TestGame({ game, send }: { game: GameView; send: () => void }) {
  const board = useFlippedCards("p1", game.cards);
  return (
    <Game
      game={game}
      opponent="Ben"
      opponentLeft={false}
      board={board}
      error={null}
      send={send}
    />
  );
}

function renderGame(game: GameView) {
  const send = vi.fn();
  render(<TestGame game={game} send={send} />);
  return send;
}

const board = () => within(screen.getByRole("list", { name: "Characters" }));
const face = (name: string) => board().getByRole("button", { name });
const facesOnBoard = () => board().queryAllByRole("button").map((card) => card.textContent);
const isDown = (name: string) => face(name).getAttribute("aria-pressed") === "true";
const searchBox = () =>
  screen.getByRole<HTMLInputElement>("searchbox", { name: "Find someone on the board" });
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

  it("fills the bar as faces go down, until a single one is left", () => {
    renderGame(view({ cards: [LENA, ...PEOPLE], your_turn: false }));
    const filled = () => document.querySelector("progress")?.position;
    expect(filled()).toBe(0);

    fireEvent.click(face("Lena"));
    expect(filled()).toBe(0.5);

    fireEvent.click(face("Cher"));
    expect(filled()).toBe(1);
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

  it("takes a player with a keyboard to a picked face's buttons, and back", () => {
    renderGame(view());
    click("Who is it?");
    face("Lena").focus();

    fireEvent.click(face("Lena"));
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Lena" }));

    screen.getByRole("button", { name: "Close" }).focus();
    click("Close");
    expect(document.activeElement).toBe(face("Lena"));
  });

  it("tells screen readers which faces are down while picking", () => {
    renderGame(view());
    fireEvent.click(face("Hiro"));

    click("Who is it?");

    expect(face("Hiro, flipped down")).toBeTruthy();
    expect(face("Lena")).toBeTruthy();
  });

  it("finds someone by name, country or job", () => {
    renderGame(view({ cards: PEOPLE }));

    fireEvent.change(searchBox(), { target: { value: "armen" } });
    expect(facesOnBoard()).toEqual(["Cher"]);

    fireEvent.change(searchBox(), { target: { value: "nobody" } });
    expect(facesOnBoard()).toEqual([]);
    expect(screen.getByText("No faces to show here.")).toBeTruthy();
  });

  it("forgets the search when the next game starts", () => {
    const { rerender } = render(<TestGame game={view({ cards: PEOPLE })} send={vi.fn()} />);
    fireEvent.change(searchBox(), { target: { value: "armen" } });

    rerender(<TestGame game={view()} send={vi.fn()} />);

    expect(facesOnBoard()).toEqual(["Hiro", "Lena"]);
    expect(searchBox().value).toBe("");
  });

  it("starts the next game with nobody picked", () => {
    const { rerender } = render(<TestGame game={view()} send={vi.fn()} />);
    click("Who is it?");
    fireEvent.click(face("Lena"));

    // The same people again, in another order.
    const next = view({ cards: [LENA, HIRO], phase: "choosing", your_character: null });
    rerender(<TestGame game={next} send={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Hide Lena" })).toBeNull();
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

  it.each([
    ["the winner", true],
    ["not the loser", false],
  ])("throws confetti for %s", (_, you_won) => {
    renderGame(view({ phase: "over", their_character: "lena", you_won }));

    expect(document.querySelector(".confetti") !== null).toBe(you_won);
  });
});

describe("guessing", () => {
  it("is only possible on the player's own turn", () => {
    const send = vi.fn();
    const { rerender } = render(<TestGame game={view()} send={send} />);
    click("Make a guess");
    fireEvent.click(face("Lena"));

    // They ask a question first, so they have to wait for the answer.
    rerender(<TestGame game={view({ phase: "answering", question: "Hat?" })} send={send} />);
    expect(screen.queryByRole("button", { name: "Guess Lena" })).toBeNull();

    click("Who is it?");
    fireEvent.click(face("Lena"));
    expect(screen.queryByRole("button", { name: "Guess Lena" })).toBeNull();
  });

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

describe("flipping down everyone an answer rules out", () => {
  const cards = [person("Ann"), person("Bea"), person("Cal", { gender: "man" }), LENA];
  const answered = (question: string, answer: boolean | null): AnsweredQuestion[] => [
    { you_asked: true, question, answer, guess: null },
  ];
  const afterAsking = (question: string, answer: boolean | null) =>
    view({ cards, your_character: "ann", your_turn: false, history: answered(question, answer) });

  it("does it in one click, and can undo it", () => {
    renderGame(afterAsking("Is it a man?", true));

    click("Flip down the 3 faces your answers ruled out");
    expect(cards.map((card) => isDown(card.name))).toEqual([true, true, false, true]);
    expect(screen.queryByRole("button", { name: /your answers ruled out/ })).toBeNull();

    click("Undo flip");
    expect(cards.some((card) => isDown(card.name))).toBe(false);
  });

  it("goes by all the answers to the player's own questions, and only those", () => {
    const history: AnsweredQuestion[] = [
      { you_asked: true, question: "Is it a man?", answer: false, guess: null },
      { you_asked: true, question: "Is it Ann?", answer: false, guess: "ann" },
      { you_asked: false, question: "Is it a woman?", answer: false, guess: null },
    ];
    renderGame(view({ cards, history }));

    click(/your answers ruled out/);

    expect(cards.map((card) => isDown(card.name))).toEqual([true, false, true, false]);
  });

  it("only counts faces that are still up", () => {
    renderGame(afterAsking("Is it a man?", true));

    fireEvent.click(face("Ann"));
    fireEvent.click(face("Bea"));

    expect(screen.getByRole("button", { name: "Flip down the face your answers ruled out" })).toBeTruthy();
  });

  it.each([
    ["the cards don't know the answer", afterAsking("Are they tall?", true)],
    ["the other player wasn't sure", afterAsking("Is it a man?", null)],
    ["nothing was asked yet", view({ cards })],
  ])("offers nothing when %s", (_, game) => {
    renderGame(game);

    expect(screen.queryByRole("button", { name: /your answers ruled out/ })).toBeNull();
  });
});

describe("the other player's turn", () => {
  const answered = { question: "Tall?", answer: null, guess: null };

  it.each([
    ["is on its own", false, "They're thinking of a question…"],
    ["has faces to flip", true, "While they think, flip down the faces your answers ruled out."],
  ])("says so when the player %s", (_, you_asked, text) => {
    renderGame(view({ your_turn: false, history: [{ ...answered, you_asked }] }));

    expect(screen.getByText(text)).toBeTruthy();
  });
});

describe("the bar for a player who scrolled down", () => {
  /** Pretends that the turn panel has been scrolled off the screen. */
  function scrollPanelAway() {
    let report: IntersectionObserverCallback;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    return () =>
      act(() =>
        report([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver),
      );
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reminds a player who still has to pick a character", () => {
    const scroll = scrollPanelAway();
    renderGame(view({ phase: "choosing", your_turn: false, your_character: null }));
    scroll();

    expect(document.querySelector(".action-bar")?.textContent).toContain("Pick your character");
    fireEvent.click(screen.getAllByRole("button", { name: "Surprise me" })[1]);

    expect(screen.getByRole("button", { name: /^Hide / })).toBeTruthy();
  });

  it("answers a question from there", () => {
    const scroll = scrollPanelAway();
    const send = renderGame(view({ phase: "answering", your_turn: false, question: "Rich?" }));
    expect(screen.getAllByRole("button", { name: "No" })).toHaveLength(1);

    scroll();

    const [, inBar] = screen.getAllByRole("button", { name: "No" });
    fireEvent.click(inBar);
    expect(send).toHaveBeenCalledWith({ type: "answer", answer: false });
  });

  it("says that it's the player's turn, and lets them guess", () => {
    const scroll = scrollPanelAway();
    const send = renderGame(view());
    scroll();

    expect(screen.getAllByText("Your turn")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Ask a question" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Make a guess" })[1]);
    fireEvent.click(face("Lena"));
    click("Guess Lena");
    expect(send).toHaveBeenCalledWith({ type: "guess", character_id: "lena" });
  });

  it.each([
    ["the other player is still picking", view({ phase: "choosing", your_turn: false }), "Waiting for Ben to pick…"],
    ["nobody has asked yet", view({ your_turn: false }), "Ben is thinking of a question…"],
    ["the other player has to answer", view({ phase: "answering", question: "Rich?" }), "Waiting for Ben to answer…"],
  ])("says what the player is waiting for when %s", (_, game, text) => {
    const scroll = scrollPanelAway();
    renderGame(game);
    scroll();

    expect(document.querySelector(".action-bar")?.textContent).toBe(text);
  });

  it("says who won, and who the other player was hiding", () => {
    const scroll = scrollPanelAway();
    renderGame(view({ phase: "over", their_character: "lena", you_won: false }));
    scroll();

    expect(screen.getByText("They were hiding Lena.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Play again" })).toHaveLength(2);
  });
});
