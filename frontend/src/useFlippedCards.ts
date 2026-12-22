import { useCallback, useEffect, useState } from "react";

import type { Phase } from "./types";

interface Flipped {
  down: ReadonlySet<string>;
  /** What was down before the last flip of many cards at once, to undo it. */
  before: ReadonlySet<string> | null;
}

const NOTHING: Flipped = { down: new Set(), before: null };

function load(key: string): Flipped {
  try {
    const down = JSON.parse(sessionStorage.getItem(key) ?? "[]") as string[];
    return { ...NOTHING, down: new Set(down) };
  } catch {
    return NOTHING;
  }
}

/**
 * The faces this player has flipped down. Only this browser needs them, so
 * they never go to the server; sessionStorage keeps them through a reload.
 */
export function useFlippedCards(code: string, phase: Phase | undefined) {
  const key = `betamatch.flipped.${code}`;
  const [flipped, setFlipped] = useState(() => load(key));
  const [lastPhase, setLastPhase] = useState(phase);

  // A rematch (game over -> a new game) starts with every face up again.
  // Adjusting state while rendering, instead of in an effect, avoids drawing
  // one frame of the new game with the old board.
  if (phase !== lastPhase) {
    setLastPhase(phase);
    if (lastPhase === "over") {
      setFlipped(NOTHING);
    }
  }

  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify([...flipped.down]));
  }, [key, flipped]);

  const toggle = useCallback((id: string) => {
    setFlipped(({ down }) => {
      const next = new Set(down);
      if (!next.delete(id)) {
        next.add(id);
      }
      return { down: next, before: null };
    });
  }, []);

  const flipDown = useCallback((ids: string[]) => {
    setFlipped(({ down }) => ({ down: new Set([...down, ...ids]), before: down }));
  }, []);

  const undo = useCallback(() => {
    setFlipped(({ down, before }) => ({ down: before ?? down, before: null }));
  }, []);

  return {
    flipped: flipped.down,
    toggle,
    flipDown,
    /** Puts back what flipDown just did, or null if there's nothing to undo. */
    undo: flipped.before && undo,
  };
}

export type FlippedCards = ReturnType<typeof useFlippedCards>;
