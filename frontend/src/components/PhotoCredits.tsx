import { useEffect, useRef, useState, type ReactNode } from "react";

import { getPhotoCredits } from "../api";
import type { PhotoCredit } from "../types";

/** A link that opens the credits of every photo. */
export function PhotoCredits() {
  const [open, setOpen] = useState(false);

  return (
    <footer className="credits-link">
      <button type="button" className="link" onClick={() => setOpen(true)}>
        Photo credits
      </button>
      {open && <CreditsDialog onClose={() => setOpen(false)} />}
    </footer>
  );
}

/**
 * A modal and not a page of its own, so the room underneath stays connected.
 * The browser's <dialog> keeps the focus inside and closes on Escape.
 */
function CreditsDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [photos, setPhotos] = useState<PhotoCredit[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    // In development React runs effects twice, and opening twice is an error.
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  useEffect(() => {
    let cancelled = false; // ignore a reply that arrives after closing
    getPhotoCredits().then(
      (loaded) => !cancelled && setPhotos(loaded),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <dialog ref={dialogRef} className="credits" aria-labelledby="credits-title" onClose={onClose}>
      <header>
        <h2 id="credits-title">Photo credits</h2>
        <button type="button" onClick={() => dialogRef.current?.close()}>
          Close
        </button>
      </header>
      <p className="muted">
        The photos come from Wikimedia Commons, resized and cropped to fit the cards.
      </p>
      {failed && (
        <p className="error" role="alert">
          Couldn't load the credits. Close this and try again.
        </p>
      )}
      {!photos && !failed && <p className="muted">Loading…</p>}
      {photos && (
        <ul>
          {photos.map((photo) => (
            <li key={photo.name}>
              <strong>{photo.name}</strong>
              <span>Photo: {photo.author}</span>
              <span>
                {photo.license_url ? (
                  <NewTabLink href={photo.license_url}>{photo.license}</NewTabLink>
                ) : (
                  photo.license
                )}
                {" · "}
                <NewTabLink href={photo.source}>
                  Wikimedia Commons<span className="sr-only"> page for {photo.name}</span>
                </NewTabLink>
              </span>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}

/** Opens in a new tab, so following a link doesn't leave the game. */
function NewTabLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
