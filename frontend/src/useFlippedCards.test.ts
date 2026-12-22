import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HIRO, LENA } from "./test-helpers";
import { forgetFlippedCards, useFlippedCards } from "./useFlippedCards";

const CARDS = [HIRO, LENA];

function renderBoard(cards: typeof CARDS | undefined = CARDS) {
  return renderHook(({ cards }) => useFlippedCards("p1", cards), { initialProps: { cards } });
}

describe("useFlippedCards", () => {
  it("flips a card down and back up", () => {
    const { result } = renderBoard();

    act(() => result.current.toggle("hiro"));
    expect([...result.current.flipped]).toEqual(["hiro"]);

    act(() => result.current.toggle("hiro"));
    expect(result.current.flipped.size).toBe(0);
  });

  it("flips many cards at once, and undoes it", () => {
    const { result } = renderBoard();
    act(() => result.current.toggle("hiro"));
    expect(result.current.undo).toBeNull();

    act(() => result.current.flipDown(["hiro", "lena"]));
    expect([...result.current.flipped]).toEqual(["hiro", "lena"]);

    act(() => result.current.undo!());
    expect([...result.current.flipped]).toEqual(["hiro"]);
    expect(result.current.undo).toBeNull();
  });

  it("can't undo anymore after the next flip", () => {
    const { result } = renderBoard();

    act(() => result.current.flipDown(["hiro"]));
    act(() => result.current.toggle("lena"));

    expect(result.current.undo).toBeNull();
  });

  it("remembers flipped cards after a reload, also before the game has arrived", () => {
    const first = renderBoard();
    act(() => first.result.current.toggle("lena"));
    first.unmount();

    const { result, rerender } = renderHook(({ cards }) => useFlippedCards("p1", cards), {
      initialProps: { cards: undefined as typeof CARDS | undefined },
    });
    rerender({ cards: CARDS });

    expect([...result.current.flipped]).toEqual(["lena"]);
  });

  it("keeps the boards of two players in one browser apart", () => {
    const { result } = renderBoard();
    act(() => result.current.toggle("lena"));

    const other = renderHook(() => useFlippedCards("p2", CARDS));

    expect(other.result.current.flipped.size).toBe(0);
  });

  it("forgets a player who has left the room", () => {
    const { result, unmount } = renderBoard();
    act(() => result.current.toggle("lena"));
    unmount();
    expect(localStorage).toHaveLength(1);

    forgetFlippedCards("p1");

    expect(localStorage).toHaveLength(0);
  });

  it("starts every new game with all faces up", () => {
    const { result, rerender } = renderBoard();
    act(() => result.current.toggle("hiro"));

    // Every message brings the same cards in a new list.
    rerender({ cards: [...CARDS] });
    expect(result.current.flipped.size).toBe(1);

    // The same people again, but shuffled: that's another game.
    rerender({ cards: [LENA, HIRO] });
    expect(result.current.flipped.size).toBe(0);
  });
});
