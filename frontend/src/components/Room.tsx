import { useEffect, useState } from "react";

import { getCharacters } from "../api";
import { tabTitle } from "../tabTitle";
import type { Character, Ticket } from "../types";
import { useRoomSocket } from "../useRoomSocket";
import { Conversation } from "./Conversation";
import { Game } from "./Game";
import { Waiting } from "./Waiting";

const ERROR_VISIBLE_MS = 4000;

/** The deck never changes during a game, so it's fetched once per room screen. */
function useCharacters() {
  const [characters, setCharacters] = useState<Character[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false; // ignore a reply that arrives after unmounting
    getCharacters().then(
      (deck) => !cancelled && setCharacters(deck),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return { characters, failed };
}

interface Props {
  ticket: Ticket;
  onLeave: (notice?: string | null) => void;
}

export function Room({ ticket, onLeave }: Props) {
  const room = useRoomSocket(ticket);
  const { characters, failed } = useCharacters();
  const me = room.players[ticket.seat];
  const opponent = room.players[ticket.seat === 0 ? 1 : 0];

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
  const opponentName = opponent?.name;
  useEffect(() => {
    document.title = tabTitle(room.game, opponentName);
  }, [room.game, opponentName]);
  // Back to the plain name when the player leaves the room.
  useEffect(() => {
    return () => {
      document.title = tabTitle(null, undefined);
    };
  }, []);

  function leave() {
    if (window.confirm("Leave this room? You won't be able to come back to this game.")) {
      onLeave();
    }
  }

  return (
    <div className="room">
      <header className="topbar">
        <span className="brand small">BetaMatch</span>
        <span className="room-code">
          Room <strong className="code">{ticket.code}</strong>
        </span>
        <ul className="players" aria-label="Players">
          {room.players.map((player, seat) => (
            <li key={seat} className={`seat-${seat} ${player.online ? "online" : "offline"}`}>
              {player.name}
              {seat === ticket.seat && " (you)"}
              <span className="sr-only">{player.online ? " online" : " offline"}</span>
            </li>
          ))}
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
      {room.game && opponent && !opponent.online && (
        <p className="banner" role="status">
          {opponent.name} is offline. The game carries on when they're back.
        </p>
      )}

      {failed && (
        <p className="error" role="alert">
          Couldn't load the characters. Reload the page to try again.
        </p>
      )}

      <div className="layout">
        <div className="play">
          {room.game && characters ? (
            <Game
              code={ticket.code}
              game={room.game}
              characters={characters}
              opponent={opponent?.name ?? "Your friend"}
              error={room.error}
              send={room.send}
            />
          ) : (
            !room.game && <Waiting code={ticket.code} opponent={opponent} />
          )}
        </div>
        <aside className="side">
          <Conversation
            thread={room.thread}
            game={room.game}
            myName={me?.name ?? "You"}
            mySeat={ticket.seat}
            opponent={opponent?.name}
            send={room.send}
          />
        </aside>
      </div>
    </div>
  );
}
