const PIECES = 40;

/** Falls once, when this player wins. Just for show. */
export function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => (
        // Not random, but these steps are uneven enough to look it.
        <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 130) % 900}ms` }} />
      ))}
    </div>
  );
}
