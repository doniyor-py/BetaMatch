import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { startQuestion } from "../questionBox";
import type { ThreadItem } from "../roomState";
import { person, view } from "../test-helpers";
import type { GameView } from "../types";
import { Conversation } from "./Conversation";

function renderConversation(
  game: GameView | null,
  thread: ThreadItem[] = [],
  flipped: string[] = [],
) {
  const send = vi.fn(() => true);
  const conversation = (game: GameView | null, thread: ThreadItem[]) => (
    <Conversation
      thread={thread}
      game={game}
      flipped={new Set(flipped)}
      myName="Ann"
      mySeat={0}
      opponent="Ben"
      opponentLeft={false}
      send={send}
    />
  );
  const { rerender } = render(conversation(game, thread));
  updateGame = (next) => rerender(conversation(next, thread));
  updateThread = (next) => rerender(conversation(game, next));
  return send;
}
/** What the server sends next. */
let updateGame: (game: GameView) => void;
let updateThread: (thread: ThreadItem[]) => void;

function type(text: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
}

describe("Conversation", () => {
  it("shows the player's own question while it waits for an answer", () => {
    renderConversation(view({ phase: "answering", question: "Hat?" }));

    expect(screen.getByRole("listitem").textContent).toBe("Ann Hat?Waiting…");
  });

  it("scrolls to the newest line", () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(500);

    renderConversation(view(), [{ id: 1, kind: "chat", from: "Ben", seat: 1, text: "hi" }]);

    expect(screen.getByRole("list").scrollTop).toBe(500);
    vi.restoreAllMocks();
  });

  it("sends chat when it isn't the player's turn to ask", () => {
    const send = renderConversation(view({ your_turn: false }));

    type("  good luck!  ");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(send).toHaveBeenCalledWith({ type: "chat", text: "good luck!" });
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("");
  });

  it("keeps what the player wrote when it couldn't be sent", () => {
    const send = renderConversation(view());
    send.mockReturnValue(false);

    type("Glasses?");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Glasses?");
  });

  it("sends a question on the player's turn", () => {
    const send = renderConversation(view());

    type("Glasses?");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(send).toHaveBeenCalledWith({ type: "ask", text: "Glasses?" });
  });

  it("can chat on the player's turn without asking", () => {
    const send = renderConversation(view());

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    type("thinking…");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(send).toHaveBeenCalledWith({ type: "chat", text: "thinking…" });
  });

  it("doesn't turn a half-written chat message into a question", () => {
    const send = renderConversation(view({ your_turn: false }));
    type("haha good one");

    updateGame(view());
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(send).toHaveBeenCalledWith({ type: "chat", text: "haha good one" });
  });

  it("puts the cursor in the box when the player's turn starts, unless they're typing elsewhere", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const search = document.body.appendChild(document.createElement("input"));
    renderConversation(view({ your_turn: false }));
    const box = screen.getByRole("textbox", { name: "Chat message" });

    updateGame(view());
    expect(document.activeElement).toBe(box);

    updateGame(view({ your_turn: false }));
    search.focus();
    updateGame(view());
    expect(document.activeElement).toBe(search);
    search.remove();
    vi.unstubAllGlobals();
  });

  it("is ready for a question when the player asks for that elsewhere", () => {
    renderConversation(view());
    fireEvent.click(screen.getByRole("button", { name: "Chat" }));

    act(startQuestion);

    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Your question" }));
  });

  it("shows a chat message on top while the conversation is off screen", () => {
    let scrolledTo = (_isIntersecting: boolean) => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
          scrolledTo = (isIntersecting) => act(() => report([{ isIntersecting }]));
        }
        observe() {}
        disconnect() {}
      },
    );
    renderConversation(view(), [{ id: 1, kind: "chat", from: "Ben", seat: 1, text: "Hello?" }]);
    const toast = () => screen.queryByRole("button", { name: "Ben: Hello?" });

    scrolledTo(false);
    expect(toast()).toBeNull(); // it was on screen before

    updateThread([{ id: 2, kind: "chat", from: "Ben", seat: 1, text: "Hello?" }]);
    expect(toast()).toBeTruthy();

    scrolledTo(true);
    expect(toast()).toBeNull();
    vi.unstubAllGlobals();
  });

  it("shows questions with their answers next to the chat", () => {
    renderConversation(view(), [
      { id: 1, kind: "chat", from: "Ben", seat: 1, text: "hi" },
      { id: 2, kind: "question", you_asked: true, question: "Glasses?", answer: false, guess: null },
      { id: 3, kind: "question", you_asked: true, question: "Rich?", answer: null, guess: null },
      { id: 4, kind: "question", you_asked: false, question: "Is it Hiro?", answer: true, guess: "hiro" },
      { id: 5, kind: "result", you_won: false, they_hid: "Lena" },
    ]);

    const lines = screen.getAllByRole("listitem").map((line) => line.textContent);
    expect(lines).toEqual([
      "Ben hi",
      "Ann Glasses?No",
      "Ann Rich?Not sure",
      "Ben Is it Hiro?Right!",
      "Ben won. Ben was hiding Lena.",
    ]);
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
      { id: 2, kind: "question", you_asked: false, question: "Hat?", answer: true, guess: null },
    ]);

    expect(screen.getByText("hi").previousElementSibling?.className).toBe("who seat-0");
    expect(screen.getByText("Ben").className).toBe("who seat-1");
  });

  it("shows a question that is waiting for its answer", () => {
    renderConversation(view({ phase: "answering", your_turn: false, question: "Hat?" }));

    expect(screen.getByRole("listitem").textContent).toBe("Ben Hat?Your answer?");
  });

  describe("ideas for a question", () => {
    // Two of four are women, one is from Japan, all are alive.
    const cards = [
      person("Ann"),
      person("Bea"),
      person("Cal", { gender: "man" }),
      person("Dai", { gender: "man", country: "Japan", continent: "Asia" }),
    ];
    const ideas = () => {
      const group = screen.queryByRole("group", { name: "Ideas for a question" });
      return group && [...group.querySelectorAll("button")].map((button) => button.textContent);
    };

    it("puts the idea in the box, so the player can still change it", () => {
      const send = renderConversation(view({ cards }));

      fireEvent.click(screen.getByRole("button", { name: "A woman?" }));
      expect(send).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));

      expect(send).toHaveBeenCalledWith({ type: "ask", text: "Is this person a woman?" });
    });

    it.each([
      ["moves the cursor to the box for a player with a mouse", true],
      ["doesn't open the keyboard of a phone", false],
    ])("%s", (_, hasMouse) => {
      vi.stubGlobal("matchMedia", () => ({ matches: hasMouse }));
      renderConversation(view({ cards }));
      screen.getByRole("textbox").blur();

      fireEvent.click(screen.getByRole("button", { name: "A woman?" }));

      expect(document.activeElement === screen.getByRole("textbox")).toBe(hasMouse);
      vi.unstubAllGlobals();
    });

    it("only asks about faces that are still up", () => {
      renderConversation(view({ cards }), [], ["ann", "bea"]);

      // Only men are left, one of them from Japan.
      expect(ideas()).toEqual(["From Africa?"]);
    });

    it("gives none while it's the other player's turn, or while chatting", () => {
      renderConversation(view({ cards, your_turn: false }));
      expect(ideas()).toBeNull();
      cleanup();

      renderConversation(view({ cards }));
      expect(ideas()).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Chat" }));
      expect(ideas()).toBeNull();
    });
  });
});
