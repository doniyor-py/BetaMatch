import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Chat } from "./Chat";

describe("Chat", () => {
  it("sends the trimmed message and clears the box", () => {
    const onSend = vi.fn();
    render(<Chat lines={[]} myName="Ann" onSend={onSend} />);
    const box = screen.getByLabelText<HTMLInputElement>("Chat message");

    fireEvent.change(box, { target: { value: "  good luck!  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(onSend).toHaveBeenCalledWith("good luck!");
    expect(box.value).toBe("");
  });

  it("marks the player's own messages", () => {
    const lines = [
      { id: 1, from: "Ann", text: "hi" },
      { id: 2, from: "Ben", text: "hello" },
    ];

    render(<Chat lines={lines} myName="Ann" onSend={vi.fn()} />);

    const [mine, theirs] = screen.getAllByRole("listitem");
    expect(mine.className).toBe("mine");
    expect(theirs.className).toBe("");
  });
});
