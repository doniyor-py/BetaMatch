import type { Character } from "../types";
import { Avatar, describeLook } from "./Avatar";

interface Props {
  characters: Character[];
  flipped: ReadonlySet<string>;
  /** While choosing or guessing, a click picks a card instead of flipping it. */
  picking: boolean;
  picked: string | null;
  /** The other player's character, once the game is over. */
  revealed: string | null;
  onCardClick: (characterId: string) => void;
}

export function Board({ characters, flipped, picking, picked, revealed, onCardClick }: Props) {
  return (
    <ul className={picking ? "board picking" : "board"} aria-label="Characters">
      {characters.map((character) => {
        const down = flipped.has(character.id);
        const classes = [
          "face",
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
              aria-pressed={picking ? picked === character.id : down}
              onClick={() => onCardClick(character.id)}
            >
              <Avatar character={character} decorative />
              <span className="face-name">{character.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
