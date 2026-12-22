import { afterEach, describe, expect, it, vi } from "vitest";

import type { Ticket } from "./types";

const ann: Ticket = { code: "ABC234", playerId: "ann", seat: 0 };
const ben: Ticket = { code: "ABC234", playerId: "ben", seat: 1 };

/** The module as another tab has it: a fresh copy with the same localStorage. */
async function openTab(): Promise<typeof import("./ticket")> {
  vi.resetModules();
  sessionStorage.clear(); // every tab has its own
  return import("./ticket");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ticket", () => {
  it("keeps this tab's seat through a reload", async () => {
    const tab = await openTab();
    expect(tab.loadTicket()).toBeNull();

    tab.saveTicket(ann);

    expect(tab.loadTicket()).toEqual(ann);
  });

  it("remembers the seat after its tab was closed", async () => {
    (await openTab()).saveTicket(ann);

    const tab = await openTab();

    expect(tab.loadTicket()).toBeNull();
    expect(tab.loadLastSeat()).toEqual(ann);
  });

  it("forgets the seat of a player who leaves, but not another tab's", async () => {
    const tab = await openTab();
    tab.saveTicket(ann);
    tab.clearTicket();
    expect(tab.loadTicket()).toBeNull();
    expect(tab.loadLastSeat()).toBeNull();

    tab.saveTicket(ann);
    localStorage.setItem("betamatch.last-seat", JSON.stringify(ben));
    tab.clearTicket();
    expect(tab.loadLastSeat()).toEqual(ben);
  });

  it("works without storage, as in some private windows", async () => {
    const tab = await openTab();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    tab.saveTicket(ann);

    expect(tab.loadTicket()).toBeNull();
    tab.clearTicket();
  });
});
