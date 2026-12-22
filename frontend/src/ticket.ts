import type { Ticket } from "./types";

// sessionStorage belongs to one tab: a reload keeps you in your seat, and two
// tabs on one computer can play each other (handy for testing).
const TICKET_KEY = "betamatch.ticket";
// localStorage is shared by all tabs and stays after closing them. It remembers
// the last seat, so a player who closed the tab can go back to their game.
const LAST_SEAT_KEY = "betamatch.last-seat";
const THIS_TAB = String(Math.random());

interface LastSeat extends Ticket {
  tab: string;
}

function read<T>(storage: () => Storage, key: string): T | null {
  try {
    return JSON.parse(storage().getItem(key) ?? "null") as T | null;
  } catch {
    return null; // storage blocked or the saved value is broken: start fresh
  }
}

/** Remember this seat, and that this tab is the one playing it. */
export function saveTicket(ticket: Ticket): void {
  try {
    sessionStorage.setItem(TICKET_KEY, JSON.stringify(ticket));
    localStorage.setItem(LAST_SEAT_KEY, JSON.stringify({ ...ticket, tab: THIS_TAB }));
  } catch {
    // Storage is blocked: the game works, but a reload loses the seat.
  }
}

export function loadTicket(): Ticket | null {
  return read<Ticket>(() => sessionStorage, TICKET_KEY);
}

export function clearTicket(): void {
  const ticket = loadTicket();
  if (!ticket) return;
  sessionStorage.removeItem(TICKET_KEY);
  // Another tab may have a seat of its own by now: leave that one alone.
  if (loadLastSeat()?.playerId === ticket.playerId) {
    localStorage.removeItem(LAST_SEAT_KEY);
  }
}

/** The seat this browser had last, also when its tab was closed. */
export function loadLastSeat(): Ticket | null {
  const seat = read<LastSeat>(() => localStorage, LAST_SEAT_KEY);
  return seat && { code: seat.code, playerId: seat.playerId, seat: seat.seat };
}

/** Whether the same player has gone on in another tab. */
export function isPlayedElsewhere(playerId: string): boolean {
  const seat = read<LastSeat>(() => localStorage, LAST_SEAT_KEY);
  return seat !== null && seat.playerId === playerId && seat.tab !== THIS_TAB;
}

/** The room code from an invite link like /?room=ABC234, or "" if there isn't one. */
export function roomFromUrl(): string {
  return new URLSearchParams(window.location.search).get("room")?.trim().toUpperCase() ?? "";
}

/** Keep ?room= in the address bar in step with the room this tab is in. */
export function showRoomInUrl(code: string | null): void {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set("room", code);
  } else {
    url.searchParams.delete("room");
  }
  window.history.replaceState(null, "", url);
}

export function inviteLink(code: string): string {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set("room", code);
  return url.toString();
}
