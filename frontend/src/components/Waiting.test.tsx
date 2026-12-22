import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Waiting } from "./Waiting";

const LINK = "http://localhost:3000/?room=ABC234";

/** jsdom has neither a clipboard nor a share menu, like some browsers. */
function browserHas(features: Partial<Record<"clipboard" | "share", unknown>>) {
  for (const [name, value] of Object.entries(features)) {
    Object.defineProperty(navigator, name, { value, configurable: true });
  }
}

afterEach(() => {
  Reflect.deleteProperty(navigator, "clipboard");
  Reflect.deleteProperty(navigator, "share");
});

describe("Waiting", () => {
  it("shows the code letter by letter, and as one word for screen readers", () => {
    render(<Waiting code="ABC234" opponent={undefined} />);

    const { parentElement } = screen.getByText("ABC234");
    const tiles = [...parentElement!.querySelectorAll("[aria-hidden]")];
    expect(tiles.map((tile) => tile.textContent)).toEqual(["A", "B", "C", "2", "3", "4"]);
  });

  it("copies the invite link", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    browserHas({ clipboard: { writeText } });
    render(<Waiting code="ABC234" opponent={undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    expect(await screen.findByRole("button", { name: "Copied!" })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it("opens the phone's share menu where there is one", () => {
    const share = vi.fn().mockRejectedValue(new Error("closed"));
    browserHas({ share });
    render(<Waiting code="ABC234" opponent={undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Send to a friend" }));

    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: LINK }));
  });

  it("has no share button in a browser without such a menu", () => {
    render(<Waiting code="ABC234" opponent={undefined} />);

    expect(screen.queryByRole("button", { name: "Send to a friend" })).toBeNull();
  });
});
