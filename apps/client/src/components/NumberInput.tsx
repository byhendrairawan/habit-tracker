import { useState } from 'react';

/**
 * Isian bilangan bulat berbatas. Angka yang sedang diketik dibiarkan apa adanya (boleh kosong sebentar),
 * dan baru dirapikan ke dalam batas saat isian ditinggalkan.
 */
export function NumberInput({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label?: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number" inputMode="numeric" min={min} max={max} aria-label={label} value={text ?? value}
      onChange={(e) => {
        setText(e.target.value);
        const n = Math.round(Number(e.target.value));
        if (e.target.value && Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
      }}
      onBlur={() => setText(null)}
    />
  );
}
