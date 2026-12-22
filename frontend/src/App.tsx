import { useCallback, useState } from "react";

import { Lobby } from "./components/Lobby";
import { Room } from "./components/Room";
import { clearTicket, loadTicket, roomFromUrl, saveTicket, showRoomInUrl } from "./ticket";
import type { Ticket } from "./types";
import { forgetFlippedCards } from "./useFlippedCards";

/** After a reload, go straight back to this tab's seat, unless the link points at another room. */
function resumeTicket(): Ticket | null {
  const ticket = loadTicket();
  const linked = roomFromUrl();
  if (!ticket || (linked && linked !== ticket.code)) return null;
  saveTicket(ticket); // this is now the tab where the seat is played
  showRoomInUrl(ticket.code);
  return ticket;
}

export default function App() {
  const [ticket, setTicket] = useState<Ticket | null>(resumeTicket);
  const [notice, setNotice] = useState<string | null>(null);

  const enter = useCallback((next: Ticket) => {
    saveTicket(next);
    showRoomInUrl(next.code);
    setNotice(null);
    setTicket(next);
  }, []);

  const leave = useCallback(
    (message: string | null = null) => {
      if (ticket) forgetFlippedCards(ticket.playerId);
      clearTicket();
      showRoomInUrl(null);
      setNotice(message);
      setTicket(null);
    },
    [ticket],
  );

  if (ticket) {
    return <Room ticket={ticket} onLeave={leave} />;
  }
  return <Lobby invitedTo={roomFromUrl()} notice={notice} onEnter={enter} />;
}
