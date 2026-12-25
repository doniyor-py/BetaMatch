import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  title: string;
  /** The text of the button that closes it. */
  closeLabel?: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A modal and not a page of its own, so whatever is underneath, like a
 * connected room, stays as it is. The browser's <dialog> keeps the focus
 * inside and closes on Escape.
 *
 * It goes into <body>, wherever it's opened from: inside the lobby's form,
 * Enter in a search box would submit the form and create the room.
 */
export function Dialog({ title, closeLabel = "Close", className = "", onClose, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    // In development React runs effects twice, and opening twice is an error.
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`dialog ${className}`}
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" onClick={() => dialogRef.current?.close()}>
          {closeLabel}
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  );
}
