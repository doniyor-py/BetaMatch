import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Character, FamousPerson } from "../types";
import { CardFace, cardLabel, describeCard } from "./CardFace";

const hiro: Character = { id: "hiro", name: "Hiro", hair: "black", glasses: true, hat: true, beard: false };

function person(name: string): FamousPerson {
  const id = name.toLowerCase().replaceAll(" ", "-");
  return {
    id,
    name,
    card_name: name,
    category: "film",
    image: `/faces/${id}.jpg`,
    credit: { author: "Ann", license: "CC0", license_url: null, source: "https://example.com" },
  };
}

describe("CardFace", () => {
  it("draws a classic card", () => {
    render(<CardFace card={hiro} />);

    const face = screen.getByRole("img", { name: "Hiro: black hair, glasses, a hat" });
    expect(face.tagName).toBe("svg");
  });

  it("shows a famous person's photo, loaded only when it's near the screen", () => {
    render(<CardFace card={person("Jane Doe")} />);

    const photo = screen.getByRole("img", { name: "Jane Doe" });
    expect(photo.getAttribute("src")).toBe("/faces/jane-doe.jpg");
    expect(photo.getAttribute("loading")).toBe("lazy");
  });

  it.each([
    ["Jane Doe", "JD"],
    ["Cher", "C"],
    ["Jane van Doe Jr.", "JV"],
  ])("shows initials when the photo of %s can't be loaded", (name, initials) => {
    render(<CardFace card={person(name)} />);

    fireEvent.error(screen.getByRole("img"));

    const fallback = screen.getByRole("img", { name });
    expect(fallback.textContent).toBe(initials);
    expect(fallback.style.background).not.toBe("");
  });

  it("tries the next person's photo after one has failed", () => {
    const { rerender } = render(<CardFace card={person("Jane Doe")} />);
    fireEvent.error(screen.getByRole("img"));

    rerender(<CardFace card={person("John Roe")} />);

    expect(screen.getByRole("img").getAttribute("src")).toBe("/faces/john-roe.jpg");
  });

  it("stays silent for screen readers when it's decorative", () => {
    render(<CardFace card={person("Jane Doe")} decorative />);

    expect(screen.queryByRole("img")).toBeNull();
  });
});

describe("cardLabel", () => {
  it("is the short card name for a famous person and the name for a drawn face", () => {
    expect(cardLabel({ ...person("Jane Featherstonehaugh"), card_name: "Jane F." })).toBe("Jane F.");
    expect(cardLabel(hiro)).toBe("Hiro");
  });
});

describe("describeCard", () => {
  it("describes a drawn face, but only names a real person", () => {
    expect(describeCard(hiro)).toBe("Hiro: black hair, glasses, a hat");
    expect(describeCard(person("Jane Doe"))).toBe("Jane Doe");
  });
});
