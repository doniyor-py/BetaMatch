import type { Ticket } from "./types";

// sessionStorage belongs to one tab: a reload keeps you in your seat, and two
// tabs on one computer can play each other (handy for testing).
const STORAGE_KEY = "betamatch.ticket";

export function saveTicket(ticket: Ticket): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ticket));
}

export function loadTicket(): Ticket | null {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    return saved ? (JSON.parse(saved) as Ticket) : null;
  } catch {
    return null; // storage blocked or the saved value is broken: start fresh
  }
}

export function clearTicket(): void {
  sessionStorage.removeItem(STORAGE_KEY);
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
