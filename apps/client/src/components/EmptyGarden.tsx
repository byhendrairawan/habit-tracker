import { PlantArt } from './Garden';

/** Ilustrasi keadaan kosong: empat tahap tanaman dari kebun, dari biji sampai semak. */
export function EmptyGarden() {
  return (
    <span className="empty-art garden" aria-hidden="true">
      {[0, 1, 2, 3].map((level) => <PlantArt key={level} level={level} color="var(--primary)" size={56} />)}
    </span>
  );
}
