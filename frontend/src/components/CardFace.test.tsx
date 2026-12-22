import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { person } from "../test-helpers";
import { CardFace } from "./CardFace";

describe("CardFace", () => {
  it("shows someone's photo, loaded only when it's near the screen", () => {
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
