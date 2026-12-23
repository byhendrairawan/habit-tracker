import { useState } from 'react';
import { useToday } from '../lib/hooks';
import { quoteOf } from '../lib/quotes';

/** Kutipan (dengan sumber dan teks asli) atau gagasan buku yang diringkas, berganti tiap hari. */
export function QuoteCard() {
  const today = useToday();
  const [skip, setSkip] = useState(0);
  const x = quoteOf(today, skip);
  return (
    <section className="card quote" aria-label="Dari Atomic Habits">
      <div className="quote-head">
        <h2 className="card-title">Dari Atomic Habits</h2>
        <button className="link small-link" onClick={() => setSkip((n) => n + 1)}>Berikutnya</button>
      </div>
      <div aria-live="polite">
        {x.kind === 'quote' ? (
          <figure>
            <blockquote>“{x.text}”</blockquote>
            <figcaption className="muted small">
              James Clear, <cite>Atomic Habits</cite>. Terjemahan bebas dari: <span lang="en">“{x.original}”</span>
            </figcaption>
          </figure>
        ) : (
          <>
            <p>{x.text}</p>
            <p className="muted small">Gagasan buku, diringkas dengan kata-kata sendiri.</p>
          </>
        )}
      </div>
    </section>
  );
}
