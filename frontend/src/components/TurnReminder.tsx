import type { ReactNode } from "react";

import type { ClientMessage, GameView } from "../types";
import { QUESTION_BOX_ID } from "./Conversation";
import { AnswerButtons, LastMove } from "./TurnPanel";

interface Props {
  game: GameView;
  opponent: string;
  send: (message: ClientMessage) => void;
  flipOffer: ReactNode;
  onSurprise: () => void;
  onStartGuess: () => void;
}

/** The turn panel in short, for a player who has scrolled down to the board. */
export function TurnReminder({
  game,
  opponent,
  send,
  flipOffer,
  onSurprise,
  onStartGuess,
}: Props) {
  switch (game.phase) {
    case "choosing":
      if (game.your_character) {
        return <p>Waiting for {opponent} to pick…</p>;
      }
      return (
        <>
          <p>
            <strong>Pick your character</strong>
          </p>
          <button type="button" onClick={onSurprise}>
            Surprise me
          </button>
        </>
      );
    case "asking":
      if (!game.your_turn) {
        return game.history.length > 0 ? (
          <>
            <LastMove game={game} opponent={opponent} />
            {flipOffer}
          </>
        ) : (
          <p>{opponent} is thinking of a question…</p>
        );
      }
      return (
        <>
          <p>
            <strong>Your turn</strong>
          </p>
          {flipOffer}
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() => document.getElementById(QUESTION_BOX_ID)?.focus()}
            >
              Ask a question
            </button>
            <button type="button" onClick={onStartGuess}>
              Make a guess
            </button>
          </div>
        </>
      );
    case "answering":
      if (game.your_turn) {
        return <p>Waiting for {opponent} to answer…</p>;
      }
      return (
        <>
          <p>
            {opponent} asks: <strong>“{game.question}”</strong>
          </p>
          <AnswerButtons game={game} send={send} />
        </>
      );
    case "over": {
      const theirs = game.cards.find((card) => card.id === game.their_character);
      return (
        <>
          <p>
            <strong>{game.you_won ? "You won!" : `${opponent} won!`}</strong> They were hiding{" "}
            {theirs?.name}.
          </p>
          <button type="button" className="primary" onClick={() => send({ type: "rematch" })}>
            Play again
          </button>
        </>
      );
    }
  }
}
