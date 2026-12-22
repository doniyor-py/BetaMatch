import type { Person } from "../types";
import { CardFace } from "./CardFace";
import { CardName } from "./CardName";

interface Props {
  cards: Person[];
  flipped: ReadonlySet<string>;
  /** While choosing or guessing, a click picks a card instead of flipping it. */
  picking: boolean;
  picked: string | null;
  /** The other player's character, once the game is over. */
  revealed: string | null;
  onCardClick: (id: string) => void;
}

export function Board({ cards, flipped, picking, picked, revealed, onCardClick }: Props) {
  return (
    <ul className={picking ? "board picking" : "board"} aria-label="Characters">
      {cards.map((card) => {
        const down = flipped.has(card.id);
        const classes = [
          "face",
          down && "down",
          picked === card.id && "picked",
          revealed === card.id && "revealed",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <li key={card.id}>
            <button
              type="button"
              className={classes}
              aria-label={card.name}
              aria-pressed={picking ? picked === card.id : down}
              onClick={() => onCardClick(card.id)}
            >
              <CardFace card={card} decorative />
              <CardName card={card} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
