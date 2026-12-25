import { facts } from "../people";
import type { Person } from "../types";
import { CardFace } from "./CardFace";
import { CardName } from "./CardName";

interface Props {
  cards: Person[];
  flipped: ReadonlySet<string>;
  /** Whether a click picks a card, to hide, guess or look at, instead of flipping it. */
  picking: boolean;
  picked: string | null;
  /** The other player's character, once the game is over. */
  revealed: string | null;
  onCardClick: (id: string) => void;
}

/** Scroll just far enough that the bar for a picked card doesn't cover the card itself. */
function keepInView(face: HTMLElement) {
  // In the next frame, because the bar isn't there yet.
  requestAnimationFrame(() => face.scrollIntoView({ block: "nearest" }));
}

export function Board({ cards, flipped, picking, picked, revealed, onCardClick }: Props) {
  return (
    <ul className="board" aria-label="Characters">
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
              // While picking, "pressed" means picked, so say the other thing in words.
              aria-label={picking && down ? `${card.name}, flipped down` : card.name}
              aria-pressed={picking ? picked === card.id : down}
              // With a mouse, resting on a face says who it is.
              title={`${card.name}: ${card.about}. ${facts(card)}`}
              onClick={(event) => {
                onCardClick(card.id);
                if (picking) keepInView(event.currentTarget);
              }}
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
