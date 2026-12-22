import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Phase } from "./types";
import { useFlippedCards } from "./useFlippedCards";

beforeEach(() => {
  sessionStorage.clear();
});

describe("useFlippedCards", () => {
  it("flips a card down and back up", () => {
    const { result } = renderHook(() => useFlippedCards("ABC234", "asking"));

    act(() => result.current.toggle("hiro"));
    expect([...result.current.flipped]).toEqual(["hiro"]);

    act(() => result.current.toggle("hiro"));
    expect(result.current.flipped.size).toBe(0);
  });

  it("flips many cards at once, and undoes it", () => {
    const { result } = renderHook(() => useFlippedCards("ABC234", "asking"));
    act(() => result.current.toggle("hiro"));
    expect(result.current.undo).toBeNull();

    act(() => result.current.flipDown(["hiro", "lena"]));
    expect([...result.current.flipped]).toEqual(["hiro", "lena"]);

    act(() => result.current.undo!());
    expect([...result.current.flipped]).toEqual(["hiro"]);
    expect(result.current.undo).toBeNull();
  });

  it("can't undo anymore after the next flip", () => {
    const { result } = renderHook(() => useFlippedCards("ABC234", "asking"));

    act(() => result.current.flipDown(["hiro"]));
    act(() => result.current.toggle("lena"));

    expect(result.current.undo).toBeNull();
  });

  it("remembers flipped cards after a reload", () => {
    const first = renderHook(() => useFlippedCards("ABC234", "asking"));
    act(() => first.result.current.toggle("lena"));
    first.unmount();

    const { result } = renderHook(() => useFlippedCards("ABC234", "asking"));

    expect(result.current.flipped.has("lena")).toBe(true);
  });

  it("turns every card face up when a rematch starts", () => {
    const { result, rerender } = renderHook(({ phase }) => useFlippedCards("ABC234", phase), {
      initialProps: { phase: "asking" as Phase },
    });
    act(() => result.current.toggle("hiro"));

    rerender({ phase: "over" });
    expect(result.current.flipped.has("hiro")).toBe(true);

    rerender({ phase: "asking" });
    expect(result.current.flipped.size).toBe(0);
  });
});
