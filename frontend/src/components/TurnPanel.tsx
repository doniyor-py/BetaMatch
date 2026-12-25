import type { ReactNode, Ref } from "react";

import { startQuestion } from "../questionBox";
import { traitOf } from "../traits";
import { toMove } from "../turns";
import type { AnsweredQuestion, ClientMessage, GameView, Person } from "../types";
import { CardFace } from "./CardFace";
import { PersonFacts } from "./PersonFacts";

type Send = (message: ClientMessage) => void;

export interface TurnProps {
  game: GameView;
  opponent: string;
  /** They've left for good, so there are no more moves. */
  opponentLeft: boolean;
  send: Send;
  /** An offer to flip down the faces that the last answer ruled out. */
  flipOffer: ReactNode;
  /** Pick a character at random, for players who can't decide. */
  onSurprise: () => void;
  /** Switch the board to guess mode, where a click picks a card. */
  onStartGuess: () => void;
}

/** What this player can do right now. Every move goes to the server, which decides what happens. */
export function TurnPanel({ ref, ...props }: TurnProps & { ref?: Ref<HTMLElement> }) {
  const { game, opponentLeft } = props;
  const mine = game.cards.find((card) => card.id === game.your_character);
  const ending = game.you_won ? "won" : "lost";
  const state =
    game.phase === "over" ? ending : !opponentLeft && toMove(game).you && "to-move";

  return (
    <section ref={ref} className={state ? `card turn ${state}` : "card turn"}>
      {mine && (
        <div className="secret">
          <CardFace card={mine} />
          <div>
            <span className="label">You're hiding</span>
            <PersonFacts person={mine} />
          </div>
        </div>
      )}
      <div className="turn-body">
        <TurnBody {...props} mine={mine} />
      </div>
    </section>
  );
}

function TurnBody({
  game,
  mine,
  opponent,
  opponentLeft,
  send,
  flipOffer,
  onSurprise,
  onStartGuess,
}: TurnProps & { mine: Person | undefined }) {
  if (opponentLeft && game.phase !== "over") {
    return (
      <>
        <h2>This game has stopped</h2>
        <p className="muted">It can't go on without {opponent}.</p>
      </>
    );
  }

  if (game.phase === "choosing") {
    if (!mine) {
      return (
        <>
          <h2>Pick your character</h2>
          <p className="muted">
            Choose a face on the board to hide. {opponent}{" "}
            {game.they_chose ? "has already picked theirs." : "is picking theirs too."}
          </p>
          <div>
            <button type="button" onClick={onSurprise}>
              Surprise me
            </button>
          </div>
        </>
      );
    }
    return (
      <>
        <h2>Waiting for {opponent} to pick…</h2>
        <p className="muted">Questions start as soon as they've chosen.</p>
      </>
    );
  }

  if (game.phase === "over") {
    const theirs = game.cards.find((card) => card.id === game.their_character);
    return (
      <>
        <h2 className="result">{game.you_won ? "You won!" : `${opponent} won!`}</h2>
        {theirs && (
          <div className="reveal">
            <CardFace card={theirs} decorative />
            <p>
              {game.you_won
                ? `You guessed it: ${opponent} was hiding `
                : `${opponent} guessed your character first. They were hiding `}
              <strong>{theirs.name}</strong>, {theirs.about}.
            </p>
          </div>
        )}
        {!opponentLeft && (
          <div>
            <button type="button" className="primary" onClick={() => send({ type: "rematch" })}>
              Play again
            </button>
          </div>
        )}
      </>
    );
  }

  if (game.phase === "answering") {
    // While answering, your_turn is still true for the player who asked.
    if (game.your_turn) {
      return (
        <>
          <h2>Waiting for {opponent} to answer…</h2>
          <p className="question">“{game.question}”</p>
        </>
      );
    }
    return (
      <>
        <h2>{opponent} asks:</h2>
        <p className="question">“{game.question}”</p>
        <AnswerButtons game={game} send={send} />
      </>
    );
  }

  if (!game.your_turn) {
    const gotAnswers = game.history.some((question) => question.you_asked);
    return (
      <>
        <h2>{opponent}'s turn</h2>
        <LastMove game={game} opponent={opponent} />
        {flipOffer || (
          <p className="muted">
            {gotAnswers
              ? "While they think, flip down the faces your answers ruled out."
              : "They're thinking of a question…"}
          </p>
        )}
      </>
    );
  }

  // On a phone the box to write in comes after the panel, for a screen reader even
  // after the whole board.
  const askAQuestion = (
    <button type="button" className="link" onClick={startQuestion}>
      Ask a yes/no question
    </button>
  );
  const makeAGuess = (
    <button type="button" className="link" onClick={onStartGuess}>
      Make a guess
    </button>
  );
  // Any name works as an example, as long as it's on the board.
  const example = game.cards.find((card) => card.id !== game.your_character);

  return (
    <>
      <h2>Your turn</h2>
      <LastMove game={game} opponent={opponent} />
      {flipOffer}
      {game.history.length > 0 ? (
        <p className="muted">{askAQuestion}, or {makeAGuess}.</p>
      ) : (
        <p className="muted">
          {askAQuestion} in the conversation. To guess, ask “Is it {example?.name}?” or {makeAGuess}.
          A wrong guess ends your turn.
        </p>
      )}
    </>
  );
}

/** Yes, no and not sure, with the answer from the card when that's in there. */
export function AnswerButtons({ game, send }: { game: GameView; send: Send }) {
  const mine = game.cards.find((card) => card.id === game.your_character);
  const fact = mine && game.question ? traitOf(game.question, game.cards)?.test(mine) : null;
  return (
    <>
      {typeof fact === "boolean" && (
        <p className="muted">
          {mine?.name}'s card says <strong>{fact ? "yes" : "no"}</strong>.
        </p>
      )}
      <div className="answer-buttons">
        <button type="button" className="yes" onClick={() => send({ type: "answer", answer: true })}>
          Yes
        </button>
        <button type="button" className="no" onClick={() => send({ type: "answer", answer: false })}>
          No
        </button>
        <button type="button" onClick={() => send({ type: "answer", answer: null })}>
          Not sure
        </button>
      </div>
    </>
  );
}

/** "Yes" in green, "No" in red, and grey for a player who wasn't sure. */
export function AnswerPill({ question }: { question: AnsweredQuestion }) {
  const { answer, guess } = question;
  if (answer === null) return <span className="pill">Not sure</span>;
  const label = guess ? (answer ? "Right!" : "Wrong") : answer ? "Yes" : "No";
  return <span className={answer ? "pill yes" : "pill no"}>{label}</span>;
}

/** One line about the move just made, so nobody has to look for it in the conversation. */
export function LastMove({ game, opponent }: Pick<TurnProps, "game" | "opponent">) {
  const last = game.history.at(-1);
  if (!last) return null;
  if (last.guess) {
    // Only a wrong guess gets here: a right one ends the game.
    return (
      <p>
        {last.you_asked ? "Your guess" : `${opponent}'s guess`} “{last.question}” was wrong.
      </p>
    );
  }
  return (
    <p>
      {last.you_asked ? opponent : "You"} answered <AnswerPill question={last} /> to “
      {last.question}”
    </p>
  );
}
