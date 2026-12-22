import { byGroup } from "./people";
import type { Person } from "./types";

// Same limits as MIN_CARDS and MAX_CARDS in backend/app/people.py.
export const BOARD_SIZES = [50, 75, 100];
export const MIN_PEOPLE = 50;

/** Who a host wants to play with, and on how big a board. */
export interface Choice {
  /**
   * Ids of the people who are left out. Not of who is in: this way, someone who
   * joins the deck later is in the game without the host doing anything.
   */
  without: ReadonlySet<string>;
  /** Leave out the lesser-known half of every group. */
  bestKnownOnly: boolean;
  cards: number;
}

export const EVERYONE: Choice = { without: new Set(), bestKnownOnly: false, cards: 50 };

// localStorage and not sessionStorage: the choice should still be there next week.
const STORAGE_KEY = "betamatch.choice";

export function saveChoice({ without, bestKnownOnly, cards }: Choice): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ without: [...without], bestKnownOnly, cards }),
    );
  } catch {
    // Storage is blocked or full: the choice still counts for this room.
  }
}

export function loadChoice(): Choice {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return {
      without: new Set<string>(saved.without),
      bestKnownOnly: saved.bestKnownOnly === true,
      cards: BOARD_SIZES.includes(saved.cards) ? saved.cards : EVERYONE.cards,
    };
  } catch {
    return EVERYONE; // blocked, or broken by hand
  }
}

/** The better-known half of every group, so each continent keeps its own stars. */
export function bestKnown(people: Person[]): Person[] {
  const stars = byGroup(people).flatMap(([, members]) =>
    [...members].sort((a, b) => b.fame - a.fame).slice(0, Math.ceil(members.length / 2)),
  );
  const ids = new Set(stars.map((person) => person.id));
  return people.filter((person) => ids.has(person.id));
}

/** Everyone who is in the game with this choice. */
export function chosenPeople(people: Person[], { without, bestKnownOnly }: Choice): Person[] {
  const offered = bestKnownOnly ? bestKnown(people) : people;
  return offered.filter((person) => !without.has(person.id));
}

/** The same choice, with these people in the game or left out of it. */
export function include(choice: Choice, people: Person[], isIn: boolean): Choice {
  const without = new Set(choice.without);
  for (const { id } of people) {
    if (isIn) {
      without.delete(id);
    } else {
      without.add(id);
    }
  }
  return { ...choice, without };
}
