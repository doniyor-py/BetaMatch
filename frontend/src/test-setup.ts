import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount whatever a test rendered and forget what it saved (like flipped
// cards), so the next test starts from a clean page.
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
