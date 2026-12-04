import type { AnsweredQuestion } from "../types";

interface Props {
  history: AnsweredQuestion[];
  opponent: string;
}

export function History({ history, opponent }: Props) {
  // Newest first, so the latest answer is always in view.
  const newestFirst = history.map((entry, index) => ({ ...entry, number: index + 1 })).reverse();

  return (
    <section className="card history">
      <h3>Questions so far</h3>
      {newestFirst.length === 0 ? (
        <p className="muted">No questions yet.</p>
      ) : (
        <ol>
          {newestFirst.map((entry) => (
            <li key={entry.number}>
              <span>
                <span className="who">{entry.you_asked ? "You" : opponent}:</span> {entry.question}
              </span>
              <span className={entry.answer ? "pill yes" : "pill no"}>{entry.answer ? "Yes" : "No"}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
