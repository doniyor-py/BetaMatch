import type { Person, PhotoCredit, RoomInfo, Ticket } from "./types";

/** A failed request, with a message that's safe to show the player. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** The HTTP status, or undefined when the server didn't answer at all. */
    readonly status?: number,
  ) {
    super(message);
  }
}

// Longer than a sleeping server on a free plan takes to wake up.
const GIVE_UP_AFTER_MS = 70_000;

const FRIENDLY_MESSAGES: Record<number, string> = {
  404: "There's no room with that code.",
  409: "That room already has two players.",
  422: "Names must be 1 to 20 characters.",
  503: "The server is full right now. Try again in a few minutes.",
};

async function messageFor(response: Response): Promise<string> {
  if (response.status === 422) {
    // When our own code turns something down, it says why in a sentence.
    // FastAPI's own checks send a list with details for developers instead.
    const body = await response.json().catch(() => null);
    if (typeof body?.detail === "string") return `${body.detail}.`;
  }
  return FRIENDLY_MESSAGES[response.status] ?? `Something went wrong (${response.status}).`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, signal: AbortSignal.timeout(GIVE_UP_AFTER_MS) });
  } catch {
    // fetch only rejects when no response came back at all, or not in time.
    throw new ApiError("Can't reach the server. Check your connection and try again.");
  }
  if (!response.ok) {
    throw new ApiError(await messageFor(response), response.status);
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

/** Codes are typed by hand, so forgive spaces and small letters. */
function roomPath(code: string): string {
  return `/rooms/${encodeURIComponent(code.trim().toUpperCase())}`;
}

interface RoomOptions {
  /** Ids of the people to play with. Leave it out to play with everyone. */
  people?: string[];
  /** How many faces are on the board. */
  cards: number;
}

export async function createRoom(name: string, options: RoomOptions): Promise<Ticket> {
  const { code, player_id } = await post("/rooms", { name, ...options });
  return { code, playerId: player_id, seat: 0 };
}

export async function joinRoom(code: string, name: string): Promise<Ticket> {
  const { code: roomCode, player_id } = await post(`${roomPath(code)}/join`, { name });
  return { code: roomCode, playerId: player_id, seat: 1 };
}

export function getRoom(code: string): Promise<RoomInfo> {
  return request<RoomInfo>(roomPath(code));
}

/** Everyone a host can choose from. */
export function getPeople(): Promise<Person[]> {
  return request<Person[]>("/people");
}

export function getPhotoCredits(): Promise<PhotoCredit[]> {
  return request<PhotoCredit[]>("/credits");
}
