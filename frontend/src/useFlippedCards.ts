import { useCallback, useEffect, useState } from "react";

import type { Phase } from "./types";

function load(key: string): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(key) ?? "[]") as string[]);
  } catch {
    return new Set();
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
      setFlipped(new Set());
    }
  }

  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify([...flipped]));
  }, [key, flipped]);

  const toggle = useCallback((characterId: string) => {
    setFlipped((current) => {
      const next = new Set(current);
      if (next.has(characterId)) {
        next.delete(characterId);
      } else {
        next.add(characterId);
      }
      return next;
    });
  }, []);

  return { flipped, toggle };
}

export type FlippedCards = ReturnType<typeof useFlippedCards>;
