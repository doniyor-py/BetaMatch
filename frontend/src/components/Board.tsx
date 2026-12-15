import type { CSSProperties } from "react";

import type { Card } from "../types";
import { CardFace, cardLabel, describeCard } from "./CardFace";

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

/** Tell the stylesheet how long the longest word is, so it can shrink a label that wouldn't fit. */
function fitTo(label: string): CSSProperties {
  const longest = Math.max(...label.split(" ").map((word) => word.length));
  return { "--longest-word": longest } as CSSProperties;
}

export function Board({ cards, flipped, picking, picked, revealed, onCardClick }: Props) {
  return (
    <ul className={picking ? "board picking" : "board"} aria-label="Characters">
      {cards.map((card) => {
        const label = cardLabel(card);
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
              <span className="face-name" style={fitTo(label)}>
                {label}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
