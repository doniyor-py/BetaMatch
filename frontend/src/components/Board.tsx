import type { Card } from "../types";
import { CardFace, describeCard } from "./CardFace";

interface Props {
  cards: Card[];
  flipped: ReadonlySet<string>;
  /** While choosing or guessing, a click picks a card instead of flipping it. */
  picking: boolean;
  picked: string | null;
  /** The other player's character, once the game is over. */
  revealed: string | null;
  onCardClick: (characterId: string) => void;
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
              aria-label={describeCard(card)}
              aria-pressed={picking ? picked === card.id : down}
              onClick={() => onCardClick(card.id)}
            >
              <CardFace card={card} decorative />
              <span className="face-name">{card.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
