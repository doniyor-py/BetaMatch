import { useEffect } from "react";

import { statusFor, tabTitle } from "../tabTitle";
import { toMove } from "../turns";
import type { Ticket } from "../types";
import { useFlippedCards } from "../useFlippedCards";
import { useRoomSocket } from "../useRoomSocket";
import { Conversation } from "./Conversation";
import { Game } from "./Game";
import { PhotoCredits } from "./PhotoCredits";
import { Waiting } from "./Waiting";

const ERROR_VISIBLE_MS = 4000;

interface Props {
  ticket: Ticket;
  onLeave: (notice?: string | null) => void;
}

export function Room({ ticket, onLeave }: Props) {
  const room = useRoomSocket(ticket);
  const me = room.players[ticket.seat];
  const opponent = room.players[ticket.seat === 0 ? 1 : 0];
  const board = useFlippedCards(ticket.playerId, room.game?.cards);
  const friend = opponent?.name ?? "Your friend";
  const friendLeft = opponent?.left === true;
  const score = room.game?.score;
  // Nothing to brag about before somebody has won a game.
  const showScore = score !== undefined && score.you + score.them > 0;
  const moves = room.game && !friendLeft ? toMove(room.game) : null;

  useEffect(() => {
    if (room.status === "gone") {
      onLeave("That room has closed (the server may have restarted). Start a new one!");
    }
  }, [room.status, onLeave]);

  // Errors are short notes like "It's not your turn": let them fade away.
  const { error, dismissError } = room;
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(dismissError, ERROR_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [error, dismissError]);

  // Say in the tab's title when the game needs this player.
  const isElsewhere = room.status === "elsewhere";
  const gameHere = isElsewhere || friendLeft ? null : room.game;
  const opponentName = opponent?.name;
  useEffect(() => {
    document.title = tabTitle(gameHere, opponentName);
  }, [gameHere, opponentName]);
  // Back to the plain name when the player leaves the room.
  useEffect(() => {
    return () => {
      document.title = tabTitle(null, undefined);
    };
  }, []);

  if (isElsewhere) {
    return (
      <main className="room">
        <section className="card waiting">
          <h2>You're playing this game in another tab</h2>
          <p>Go on there, or bring the game back to this one.</p>
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            Play here
          </button>
        </section>
      </main>
    );
  }

  function leave() {
    const warning =
      room.status === "online"
        ? "Leave this room? You won't be able to come back to this game."
        : "There's no connection, so nobody will be told that you left. Leave anyway?";
    // Once the other player has left there's nothing to lose.
    if (friendLeft || window.confirm(warning)) {
      room.send({ type: "leave" });
      onLeave();
    }
  }

  return (
    <div className="room">
      <header className="topbar">
        <h1 className="brand small">BetaMatch</h1>
        <span className="room-code">
          Room <strong className="code">{ticket.code}</strong>
        </span>
        <ul className="players" aria-label="Players">
          {room.players.map((player, seat) => {
            const who = seat === ticket.seat ? "you" : "them";
            const classes = [
              `seat-${seat}`,
              player.online ? "online" : "offline",
              moves?.[who] && "to-move", // the turn panel says it in words
            ];
            return (
              <li
                key={seat}
                className={classes.filter(Boolean).join(" ")}
                data-initial={[...player.name][0].toUpperCase()}
              >
                <span className="player-name">{player.name}</span>
                {who === "you" && " (you)"}
                {showScore && (
                  <span className="score">
                    {score[who]}
                    <span className="sr-only"> won</span>
                  </span>
                )}
                <span className="sr-only">{player.online ? " online" : " offline"}</span>
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={leave}>
          Leave
        </button>
      </header>

      {room.status === "reconnecting" && (
        <p className="banner" role="status">
          Connection lost. Reconnecting…
        </p>
      )}
      {friendLeft ? (
        <p className="banner" role="status">
          {friend} has left the game.{" "}
          <button type="button" className="link" onClick={leave}>
            Back to the start
          </button>
        </p>
      ) : (
        room.game &&
        opponent &&
        !opponent.online &&
        room.status !== "reconnecting" && ( // one problem at a time: this one may be old news
          <p className="banner" role="status">
            {opponent.name} is offline. The game carries on when they're back.
          </p>
        )
      )}

      {/* For screen readers. Always there, because they only speak when text changes. */}
      <p className="sr-only" role="status">
        {room.game && !friendLeft && (statusFor(room.game, friend) ?? `Waiting for ${friend}`)}
      </p>

      <main className="layout">
        <div className="play">
          {room.game ? (
            <Game
              game={room.game}
              opponent={friend}
              opponentLeft={friendLeft}
              board={board}
              error={room.error}
              send={room.send}
            />
          ) : (
            <Waiting code={ticket.code} opponent={opponent} />
          )}
        </div>
        <aside className="side">
          <Conversation
            thread={room.thread}
            game={room.game}
            flipped={board.flipped}
            myName={me?.name ?? "You"}
            mySeat={ticket.seat}
            opponent={opponent?.name}
            opponentLeft={friendLeft}
            send={room.send}
          />
        </aside>
      </main>

      <PhotoCredits />
    </div>
  );
}
