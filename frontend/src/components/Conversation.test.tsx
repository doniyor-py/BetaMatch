import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ThreadItem } from "../roomState";
import type { GameView } from "../types";
import { Conversation } from "./Conversation";

function view(changes: Partial<GameView> = {}): GameView {
  return {
    deck: "classic",
    cards: [],
    phase: "asking",
    your_turn: false,
    your_character: "hiro",
    they_chose: true,
    question: null,
    history: [],
    their_character: null,
    you_won: null,
    ...changes,
  };
}

function renderConversation(game: GameView | null, thread: ThreadItem[] = []) {
  const send = vi.fn();
  render(
    <Conversation thread={thread} game={game} myName="Ann" mySeat={0} opponent="Ben" send={send} />,
  );
  return send;
}

function type(text: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
}

describe("Conversation", () => {
  it("sends chat when it isn't the player's turn to ask", () => {
    const send = renderConversation(view({ your_turn: false }));

    type("  good luck!  ");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(send).toHaveBeenCalledWith({ type: "chat", text: "good luck!" });
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("");
  });

  it("sends a question on the player's turn", () => {
    const send = renderConversation(view({ your_turn: true }));

    type("Glasses?");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(send).toHaveBeenCalledWith({ type: "ask", text: "Glasses?" });
  });

  it("can chat on the player's turn without asking", () => {
    const send = renderConversation(view({ your_turn: true }));

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    type("thinking…");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(send).toHaveBeenCalledWith({ type: "chat", text: "thinking…" });
  });

  it("shows questions with their answers next to the chat", () => {
    renderConversation(view(), [
      { id: 1, kind: "chat", from: "Ben", seat: 1, text: "hi" },
      { id: 2, kind: "question", you_asked: true, question: "Glasses?", answer: false, guess: false },
      { id: 3, kind: "question", you_asked: false, question: "Is it Hiro?", answer: true, guess: true },
      { id: 4, kind: "result", you_won: false },
    ]);

    const lines = screen.getAllByRole("listitem").map((line) => line.textContent);
    expect(lines).toEqual(["Ben hi", "Ann Glasses?No", "Ben Is it Hiro?Right!", "Ben won"]);
  });

  it("puts the player's own lines on their side, even if both have the same name", () => {
    renderConversation(view(), [
      { id: 1, kind: "chat", from: "Ann", seat: 0, text: "hi" },
      { id: 2, kind: "chat", from: "Ann", seat: 1, text: "hello" },
    ]);

    const [mine, theirs] = screen.getAllByRole("listitem");
    expect(mine.classList.contains("mine")).toBe(true);
    expect(theirs.classList.contains("mine")).toBe(false);
  });

  it("colors each name by the player's seat, apart from the message", () => {
    renderConversation(view(), [
      { id: 1, kind: "chat", from: "Ann", seat: 0, text: "hi" },
      { id: 2, kind: "question", you_asked: false, question: "Hat?", answer: true, guess: false },
    ]);

    expect(screen.getByText("hi").previousElementSibling?.className).toBe("who seat-0");
    expect(screen.getByText("Ben").className).toBe("who seat-1");
  });

  it("shows a question that is waiting for its answer", () => {
    renderConversation(view({ phase: "answering", your_turn: false, question: "Hat?" }));

    expect(screen.getByRole("listitem").textContent).toBe("Ben Hat?Your answer?");
  });
});
