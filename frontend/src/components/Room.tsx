import { useEffect } from "react";

import type { Ticket } from "../types";
import { useRoomSocket } from "../useRoomSocket";
import { Waiting } from "./Waiting";

interface Props {
  ticket: Ticket;
  onLeave: (notice?: string | null) => void;
}

export function Room({ ticket, onLeave }: Props) {
  const room = useRoomSocket(ticket);
  const opponent = room.players[ticket.seat === 0 ? 1 : 0];

  useEffect(() => {
    if (room.status === "gone") {
      onLeave("That room has closed (the server may have restarted). Start a new one!");
    }
  }, [room.status, onLeave]);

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
            <li key={seat} className={player.online ? "online" : "offline"}>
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

      {room.game ? <p>The game has started.</p> : <Waiting code={ticket.code} opponent={opponent} />}
    </div>
  );
}
