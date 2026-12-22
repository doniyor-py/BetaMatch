import { useEffect, useState } from "react";

import { getRoom } from "../api";
import { loadLastSeat } from "../ticket";
import type { RoomInfo, Ticket } from "../types";

interface Props {
  /** Room code from an invite link, or "". */
  invitedTo: string;
  onEnter: (ticket: Ticket) => void;
}

/**
 * A way back for a player who closed the tab with their game in it. That's
 * easily done on a phone, where links from a chat open in a window of their own.
 */
export function LastRoom({ invitedTo, onEnter }: Props) {
  const [seat] = useState(loadLastSeat);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const code = seat && (!invitedTo || invitedTo === seat.code) ? seat.code : null;

  useEffect(() => {
    if (!code) return;
    getRoom(code).then(setRoom, () => {}); // closed by now: nothing to go back to
  }, [code]);

  if (!seat || !room) return null;
  const friend = room.players[seat.seat === 0 ? 1 : 0];
  return (
    <div className="notice last-room">
      <p>
        {friend
          ? `Your game with ${friend} is still going.`
          : `Your room ${room.code} is still waiting for a friend.`}
      </p>
      <button type="button" className="primary" onClick={() => onEnter(seat)}>
        Go back to it
      </button>
    </div>
  );
}
