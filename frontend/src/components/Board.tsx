import type { Character } from "../types";
import { Avatar, describeLook } from "./Avatar";

interface Props {
  characters: Character[];
  flipped: ReadonlySet<string>;
  /** While guessing, a click picks a card instead of flipping it. */
  guessing: boolean;
  picked: string | null;
  /** The other player's character, once the game is over. */
  revealed: string | null;
  onCardClick: (characterId: string) => void;
}

export function Board({ characters, flipped, guessing, picked, revealed, onCardClick }: Props) {
  return (
    <ul className={guessing ? "board guessing" : "board"} aria-label="Characters">
      {characters.map((character) => {
        const down = flipped.has(character.id);
        const classes = [
          "card",
          down && "down",
          picked === character.id && "picked",
          revealed === character.id && "revealed",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <li key={character.id}>
            <button
              type="button"
              className={classes}
              aria-label={describeLook(character)}
              aria-pressed={guessing ? picked === character.id : down}
              onClick={() => onCardClick(character.id)}
            >
              <Avatar character={character} decorative />
              <span className="card-name">{character.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
