import { useEffect, useState } from 'react';

/** Suasana langit untuk kartu hero dan kebun, mengikuti jam lokal. */
export type Sky = 'dawn' | 'day' | 'dusk' | 'night';

export function skyAt(hour: number): Sky {
  if (hour >= 4 && hour < 11) return 'dawn';
  if (hour >= 11 && hour < 15) return 'day';
  if (hour >= 15 && hour < 18) return 'dusk';
  return 'night';
}

export const SKY_LABEL: Record<Sky, string> = { dawn: 'Pagi', day: 'Siang', dusk: 'Sore', night: 'Malam' };

/** Fase langit saat ini; diperbarui tiap menit. */
export function useSky(): Sky {
  const [s, setS] = useState<Sky>(() => skyAt(new Date().getHours()));
  useEffect(() => {
    const check = () => setS(skyAt(new Date().getHours()));
    const t = setInterval(check, 60_000);
    // Timer berhenti saat HP tidur: langit diperiksa lagi begitu aplikasi terlihat.
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return s;
}
