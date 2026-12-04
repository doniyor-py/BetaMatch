import { useMemo, useState } from "react";

import type { Character, ClientMessage, GameView } from "../types";
import { useFlippedCards } from "../useFlippedCards";
import { Board } from "./Board";
import { TurnPanel } from "./TurnPanel";

interface Props {
  code: string;
  game: GameView;
  characters: Character[];
  opponent: string;
  error: string | null;
  send: (message: ClientMessage) => void;
}

export function Game({ code, game, characters, opponent, error, send }: Props) {
  const { flipped, toggle } = useFlippedCards(code, game.phase);
  const byId = useMemo(() => new Map(characters.map((c) => [c.id, c])), [characters]);
  const [guessing, setGuessing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  // A click on a card picks it while you choose your own character, or while
  // you guess theirs. The rest of the time it flips the card.
  const choosing = game.phase === "choosing" && game.your_character === null;
  const canGuess = game.phase === "asking" && game.your_turn;
  // Guess mode only makes sense on your own turn. If the turn moves on, leave it.
  if (guessing && !canGuess) {
    setGuessing(false);
  }
  const picking = choosing || (guessing && canGuess);
  if (picked && !picking) {
    setPicked(null);
  }

  function stopGuessing() {
    setGuessing(false);
    setPicked(null);
  }

  function confirmPick() {
    if (!picked) return;
    if (choosing) {
      // Keep the card highlighted until the server confirms the choice.
      send({ type: "choose", character_id: picked });
    } else {
      send({ type: "guess", character_id: picked });
      stopGuessing();
    }
  }

  const pickedName = picked ? byId.get(picked)?.name : null;
  const stillUp = characters.filter((character) => !flipped.has(character.id));
  const lastOne = stillUp.length === 1 ? stillUp[0] : null;

  return (
    <div className="game">
      <TurnPanel
        game={game}
        opponent={opponent}
        characters={byId}
        send={send}
        onStartGuess={() => setGuessing(true)}
      />

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {choosing && pickedName && (
        <div className="pick-bar" role="status">
          <span>
            Hide <strong>{pickedName}</strong>? {opponent} will try to guess who you picked.
          </span>
          <button type="button" className="primary" onClick={confirmPick}>
            Hide {pickedName}
          </button>
        </div>
      )}

      {guessing && canGuess && (
        <div className="pick-bar" role="status">
          {pickedName ? (
            <>
              <span>
                Guess <strong>{pickedName}</strong>? If you're wrong, your turn ends.
              </span>
              <button type="button" className="primary" onClick={confirmPick}>
                Guess {pickedName}
              </button>
            </>
          ) : (
            <span>Click the character you think {opponent} is hiding.</span>
          )}
          <button type="button" onClick={stopGuessing}>
            Cancel
          </button>
        </div>
      )}

      {!picking && game.phase !== "over" && (
        <p className="board-hint">
          {lastOne && canGuess ? (
            <>
              <span>
                Only <strong>{lastOne.name}</strong> is left.
              </span>
              <button
                type="button"
                className="primary"
                onClick={() => send({ type: "guess", character_id: lastOne.id })}
              >
                Guess {lastOne.name}
              </button>
            </>
          ) : (
            <span>
              <strong>{stillUp.length}</strong> of {characters.length} faces still up. Click a face
              to flip it down once your answers rule it out.
            </span>
          )}
        </p>
      )}

      <Board
        characters={characters}
        flipped={flipped}
        picking={picking}
        picked={picked}
        revealed={game.their_character}
        onCardClick={picking ? setPicked : toggle}
      />
    </div>
  );
}
