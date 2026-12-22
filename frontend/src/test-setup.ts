import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom knows <dialog>, but not how to open or close one.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};

// Without a real layout there's nothing to scroll to.
Element.prototype.scrollIntoView = () => {};

// Unmount whatever a test rendered and forget what it saved (like flipped
// cards), so the next test starts from a clean page.
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});
