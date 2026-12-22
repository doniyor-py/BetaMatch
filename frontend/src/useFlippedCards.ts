import { useCallback, useEffect, useState } from "react";

import type { Person } from "./types";

interface Flipped {
  /** Which game this is about: the ids of its cards, in the order they were dealt. */
  dealt: string;
  down: ReadonlySet<string>;
  /** What was down before the last flip of many cards at once, to undo it. */
  before: ReadonlySet<string> | null;
}

const NOTHING: Omit<Flipped, "dealt"> = { down: new Set(), before: null };

const storageKey = (playerId: string) => `betamatch.flipped.${playerId}`;

function load(playerId: string): Flipped {
  try {
    const { dealt, down } = JSON.parse(localStorage.getItem(storageKey(playerId)) ?? "");
    return { ...NOTHING, dealt: String(dealt), down: new Set<string>(down) };
  } catch {
    return { ...NOTHING, dealt: "" }; // nothing saved yet, or storage is blocked
  }
}

function save(playerId: string, { dealt, down }: Flipped): void {
  try {
    localStorage.setItem(storageKey(playerId), JSON.stringify({ dealt, down: [...down] }));
  } catch {
    // Storage is blocked: only a reload loses them.
  }
}

/** For when a player has left the room, so their old boards don't pile up. */
export function forgetFlippedCards(playerId: string): void {
  try {
    localStorage.removeItem(storageKey(playerId));
  } catch {
    // Storage is blocked, so nothing was saved either.
  }
}

/**
 * The faces this player has flipped down. Only this browser needs them, so they
 * never go to the server. localStorage keeps them through a reload, and for a
 * player who comes back after closing the tab.
 */
export function useFlippedCards(playerId: string, cards: Person[] | undefined) {
  const [flipped, setFlipped] = useState(() => load(playerId));

  // Other cards mean another game, which starts with every face up. Adjusting
  // state while rendering, instead of in an effect, avoids drawing one frame of
  // the new game with the old board.
  const dealt = cards?.map((card) => card.id).join();
  if (dealt !== undefined && dealt !== flipped.dealt) {
    setFlipped({ ...NOTHING, dealt });
  }

  useEffect(() => save(playerId, flipped), [playerId, flipped]);

  const toggle = useCallback((id: string) => {
    setFlipped(({ dealt, down }) => {
      const next = new Set(down);
      if (!next.delete(id)) {
        next.add(id);
      }
      return { dealt, down: next, before: null };
    });
  }, []);

  const flipDown = useCallback((ids: string[]) => {
    setFlipped(({ dealt, down }) => ({ dealt, down: new Set([...down, ...ids]), before: down }));
  }, []);

  const undo = useCallback(() => {
    setFlipped(({ dealt, down, before }) => ({ dealt, down: before ?? down, before: null }));
  }, []);

  return {
    dealt: flipped.dealt,
    flipped: flipped.down,
    toggle,
    flipDown,
    /** Puts back what flipDown just did, or null if there's nothing to undo. */
    undo: flipped.before && undo,
  };
}

export type FlippedCards = ReturnType<typeof useFlippedCards>;
