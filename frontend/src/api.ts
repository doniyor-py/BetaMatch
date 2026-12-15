import type { CreditedPhoto, DeckName, Ticket } from "./types";

/** A failed request, with a message that's safe to show the player. */
export class ApiError extends Error {}

const FRIENDLY_MESSAGES: Record<number, string> = {
  404: "There's no room with that code.",
  409: "That room already has two players.",
  422: "Names must be 1 to 20 characters.",
  503: "The server is full right now. Try again in a few minutes.",
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    // fetch only rejects when no response came back at all.
    throw new ApiError("Can't reach the server. Is it running?");
  }
  if (!response.ok) {
    throw new ApiError(
      FRIENDLY_MESSAGES[response.status] ?? `Something went wrong (${response.status}).`,
    );
  }
  return (await response.json()) as T;
}

interface PlayerTicket {
  code: string;
  player_id: string;
}

function post(path: string, body: object): Promise<PlayerTicket> {
  return request<PlayerTicket>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function createRoom(name: string, deck: DeckName): Promise<Ticket> {
  const { code, player_id } = await post("/rooms", { name, deck });
  return { code, playerId: player_id, seat: 0 };
}

export async function joinRoom(code: string, name: string): Promise<Ticket> {
  const path = `/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`;
  const { code: roomCode, player_id } = await post(path, { name });
  return { code: roomCode, playerId: player_id, seat: 1 };
}

export function getPhotoCredits(): Promise<CreditedPhoto[]> {
  return request<CreditedPhoto[]>("/decks/famous/credits");
}
