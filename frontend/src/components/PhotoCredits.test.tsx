import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { CreditedPhoto } from "../types";
import { PhotoCredits } from "./PhotoCredits";

const photos: CreditedPhoto[] = [
  {
    name: "Jane Doe",
    credit: {
      author: "A. Photographer",
      license: "CC BY 4.0",
      license_url: "https://example.com/by/4.0",
      source: "https://example.com/File:Jane.jpg",
    },
  },
  {
    name: "John Roe",
    credit: {
      author: "Unknown author",
      license: "Public domain",
      license_url: null,
      source: "https://example.com/File:John.jpg",
    },
  },
];

beforeAll(() => {
  // jsdom knows <dialog>, but not how to open or close one.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function openCredits(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  render(<PhotoCredits />);
  expect(fetchMock).not.toHaveBeenCalled(); // only loaded when someone asks
  fireEvent.click(screen.getByRole("button", { name: "Photo credits" }));
  return fetchMock;
}

describe("PhotoCredits", () => {
  it("lists every person with the photographer, the licence and the Commons page", async () => {
    const fetchMock = openCredits(new Response(JSON.stringify(photos)));

    const [jane, john] = await screen.findAllByRole("listitem");

    expect(fetchMock.mock.calls[0][0]).toBe("/decks/famous/credits");
    expect(jane.textContent).toContain("Jane Doe");
    expect(jane.textContent).toContain("A. Photographer");
    const links = [...jane.querySelectorAll("a")];
    expect(links.map((link) => link.href)).toEqual([
      "https://example.com/by/4.0",
      "https://example.com/File:Jane.jpg",
    ]);
    // Leaving the page would leave the game.
    expect(links.every((link) => link.target === "_blank")).toBe(true);

    // No licence page to link to: plain text, and only the Commons link.
    expect(john.textContent).toContain("Public domain");
    expect(john.querySelectorAll("a")).toHaveLength(1);
  });

  it("closes again", async () => {
    openCredits(new Response(JSON.stringify(photos)));
    await screen.findAllByRole("listitem");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says so when the credits can't be loaded", async () => {
    openCredits(new Response("{}", { status: 500 }));

    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load the credits");
  });
});
