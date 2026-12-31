// Health Connect dengan data Samsung Health: Samsung menulis langkah, jarak dan kalori olahraga, sesi olahraga,
// dan tidur. Kalorinya kalori total per olahraga (bukan kalori aktif), jadi "Kalori aktif" harus tetap terisi.
// Pengaturan juga harus bisa menyambungkan Health Connect langsung, tanpa membuat kebiasaan dulu.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { addDays, checkInId, today } from '@habit/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECT_SOURCES, HEALTH_READ, connectHealth, healthStatus, maxByDay, pullHealth, requestHealth, sourceGranted } from '../src/lib/health';
import { HealthRow } from '../src/screens/Settings';
import { actions, getState, resetStore } from '../src/lib/store';

vi.hoisted(() => { process.env.TZ = 'Asia/Makassar'; });

type Sample = { startDate: string; endDate: string; value: number; stages?: { stage: string; durationMinutes: number }[] };
type Workout = { startDate: string; endDate: string; duration: number; totalEnergyBurned?: number };
const hc = vi.hoisted(() => ({
  native: true,
  available: { available: true } as { available: boolean; reason?: string },
  granted: [] as string[],
  aggregated: {} as Record<string, Sample[] | 'denied'>,
  samples: {} as Record<string, Sample[]>,
  workouts: [] as Workout[],
  requested: [] as string[][],
}));
vi.mock('@capacitor/core', async (orig) => {
  const m = await orig<typeof import('@capacitor/core')>();
  return { ...m, Capacitor: { ...m.Capacitor, isNativePlatform: () => hc.native, getPlatform: () => 'web', isPluginAvailable: () => false } };
});
vi.mock('@capgo/capacitor-health', () => {
  const status = (read: string[]) => ({ readAuthorized: read.filter((t) => hc.granted.includes(t)), readDenied: read.filter((t) => !hc.granted.includes(t)), writeAuthorized: [], writeDenied: [] });
  return {
    Health: {
      isAvailable: async () => hc.available,
      requestAuthorization: async ({ read }: { read: string[] }) => { hc.requested.push(read); return status(read); },
      checkAuthorization: async ({ read }: { read: string[] }) => status(read),
      openHealthConnectSettings: vi.fn(async () => {}),
      queryAggregated: async ({ dataType }: { dataType: string }) => {
        const a = hc.aggregated[dataType];
        if (a === 'denied') throw new Error('permission-denied');
        return { samples: a ?? [] };
      },
      readSamples: async ({ dataType }: { dataType: string }) => ({ samples: hc.samples[dataType] ?? [] }),
      queryWorkouts: async () => {
        if (!hc.granted.includes('workouts')) throw new Error('permission-denied');
        return { workouts: hc.workouts };
      },
    },
  };
});

const T = today();
const Y = addDays(T, -1);
const at = (day: string, hh: number, mm = 0) => new Date(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`).toISOString();
const dayBucket = (day: string, value: number): Sample => ({ startDate: new Date(`${day}T00:00:00`).toISOString(), endDate: new Date(`${addDays(day, 1)}T00:00:00`).toISOString(), value });
const habit = (health: 'steps' | 'distance' | 'calories' | 'sleep' | 'mindfulness' | 'exercise', target = 1) =>
  actions.addHabit({ name: `Auto ${health}`, icon: 'walk', color: '#2f7a4f', category: '', kind: 'build', frequency: { kind: 'daily' }, target, unit: 'x', timeOfDay: 'anytime', reminder: null, startDate: addDays(T, -10), health } as never);
const value = (id: string, day: string) => getState().checkins[checkInId(id, day)]?.value;

beforeEach(() => {
  resetStore();
  localStorage.clear();
  Object.assign(hc, { native: true, available: { available: true }, granted: [], aggregated: {}, samples: {}, workouts: [], requested: [] });
});

describe('Izin Health Connect', () => {
  it('kalori meminta kalori aktif, kalori total dan olahraga; cukup kalori total + olahraga (Samsung Health)', async () => {
    expect(HEALTH_READ.calories).toEqual(['calories', 'totalCalories', 'workouts']);
    hc.granted = ['totalCalories', 'workouts'];
    expect(await requestHealth(['calories'])).toBe(true);
    expect(hc.requested[0]).toEqual(['calories', 'totalCalories', 'workouts']);
    expect(sourceGranted('calories', new Set(['calories']))).toBe(true);
    expect(sourceGranted('calories', new Set(['totalCalories']))).toBe(false);
  });

  it('izin ditolak membuat requestHealth false', async () => {
    hc.granted = [];
    expect(await requestHealth(['steps'])).toBe(false);
  });

  it('Hubungkan meminta semua sumber Samsung Health; mindfulness hanya bila dipakai kebiasaan', async () => {
    hc.granted = ['steps', 'sleep'];
    const r = await connectHealth();
    expect(CONNECT_SOURCES).not.toContain('mindfulness');
    expect(hc.requested[0]).toEqual(['steps', 'distance', 'calories', 'totalCalories', 'workouts', 'sleep']);
    expect(r).toEqual({ granted: ['steps', 'sleep'], denied: ['distance', 'calories', 'exercise'] });
    habit('mindfulness');
    await connectHealth();
    expect(hc.requested[1]).toContain('mindfulness');
  });

  it('status membedakan perlu diperbarui dari belum terpasang', async () => {
    hc.available = { available: false, reason: 'Health Connect needs an update.' };
    expect(await healthStatus()).toBe('update');
    hc.available = { available: false, reason: 'Health Connect is unavailable on this device.' };
    expect(await healthStatus()).toBe('missing');
    hc.available = { available: true };
    expect(await healthStatus()).toBe('ok');
    hc.native = false;
    expect(await healthStatus()).toBe('unsupported');
  });
});

describe('Data Samsung Health masuk ke check-in', () => {
  it('kalori dari sesi olahraga dipakai saat tidak ada kalori aktif', async () => {
    const id = habit('calories', 300).id;
    hc.granted = ['totalCalories', 'workouts'];
    hc.aggregated.calories = 'denied';
    hc.workouts = [
      { startDate: at(T, 6), endDate: at(T, 6, 40), duration: 2400, totalEnergyBurned: 251.6 },
      { startDate: at(T, 17), endDate: at(T, 17, 20), duration: 1200, totalEnergyBurned: 90 },
      { startDate: at(Y, 7), endDate: at(Y, 7, 30), duration: 1800, totalEnergyBurned: 180.2 },
    ];
    await pullHealth(true);
    expect(value(id, T)).toBe(342);
    expect(value(id, Y)).toBe(180);
  });

  it('kalori aktif dan kalori olahraga tidak dijumlah dua kali: diambil yang terbesar per hari', async () => {
    expect(maxByDay(new Map([['a', 200], ['b', 50]]), new Map([['a', 150], ['c', 10]]))).toEqual(new Map([['a', 200], ['b', 50], ['c', 10]]));
    const id = habit('calories', 300).id;
    hc.granted = ['calories', 'totalCalories', 'workouts'];
    hc.aggregated.calories = [dayBucket(T, 410.4)];
    hc.workouts = [{ startDate: at(T, 6), endDate: at(T, 6, 40), duration: 2400, totalEnergyBurned: 250 }];
    await pullHealth(true);
    expect(value(id, T)).toBe(410);
  });

  it('langkah, jarak, olahraga dan tidur (tahap bangun dikurangi, masuk ke tanggal bangun)', async () => {
    const steps = habit('steps', 8000).id;
    const dist = habit('distance', 5).id;
    const ex = habit('exercise', 30).id;
    const sleep = habit('sleep', 7).id;
    hc.granted = ['steps', 'distance', 'workouts', 'sleep'];
    hc.aggregated.steps = [dayBucket(T, 9123), dayBucket(Y, 4000)];
    hc.aggregated.distance = [dayBucket(T, 6230)];
    hc.workouts = [{ startDate: at(T, 6), endDate: at(T, 6, 45), duration: 2700 }];
    hc.samples.sleep = [{ startDate: at(Y, 22), endDate: at(T, 5, 30), value: 450, stages: [{ stage: 'deep', durationMinutes: 90 }, { stage: 'awake', durationMinutes: 30 }] }];
    await pullHealth(true);
    expect(value(steps, T)).toBe(9123);
    expect(value(steps, Y)).toBe(4000);
    expect(value(dist, T)).toBe(6.23);
    expect(value(ex, T)).toBe(45);
    expect(value(sleep, T)).toBe(7);
    expect(value(sleep, Y)).toBeUndefined();
  });

  it('catatan manual yang lebih besar tidak ditimpa', async () => {
    const id = habit('steps', 8000).id;
    actions.setValue(id, T, 10000);
    hc.granted = ['steps'];
    hc.aggregated.steps = [dayBucket(T, 9000)];
    await pullHealth(true);
    expect(value(id, T)).toBe(10000);
  });
});

describe('Baris Health Connect di Pengaturan', () => {
  it('belum tersambung: tombol Hubungkan memunculkan izin Health Connect', async () => {
    render(<HealthRow />);
    expect(await screen.findByText(/Belum tersambung/)).toBeTruthy();
    hc.granted = ['steps', 'distance', 'calories', 'totalCalories', 'workouts', 'sleep'];
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Hubungkan/ })); });
    expect(hc.requested).toHaveLength(1);
    await waitFor(() => expect(screen.getByText(/^Tersambung: langkah, jarak, kalori aktif, tidur, olahraga/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Hubungkan/ })).toBeNull();
  });

  it('perlu diperbarui: tombol Perbarui, bukan Hubungkan', async () => {
    hc.available = { available: false, reason: 'Health Connect needs an update.' };
    render(<HealthRow />);
    expect(await screen.findByText('Health Connect perlu diperbarui dulu')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Perbarui' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Hubungkan/ })).toBeNull();
  });

  it('belum terpasang: tombol Pasang membuka Health Connect di Play Store', async () => {
    hc.available = { available: false, reason: 'Health Connect is unavailable on this device.' };
    const assign = vi.fn();
    const loc = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...loc, assign } });
    try {
      render(<HealthRow />);
      fireEvent.click(await screen.findByRole('button', { name: 'Pasang' }));
      expect(assign).toHaveBeenCalledWith('https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata');
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: loc });
    }
  });
});

describe('Manifest Android', () => {
  const app = readFileSync(resolve(__dirname, '../android/app/src/main/AndroidManifest.xml'), 'utf8');
  const lib = readFileSync(resolve(__dirname, '../../../node_modules/@capgo/capacitor-health/android/src/main/AndroidManifest.xml'), 'utf8');
  const perms = (xml: string, removed: boolean) => [...xml.matchAll(/<uses-permission android:name="android\.permission\.health\.([A-Z_]+)"( tools:node="remove")?/g)].filter((m) => !!m[2] === removed).map((m) => m[1]!);
  const merged = perms(lib, false).filter((p) => !perms(app, true).includes(p));

  it('izin baca yang dipakai Habitku tetap ada setelah digabung, izin tulis tidak ada', () => {
    for (const p of ['READ_STEPS', 'READ_DISTANCE', 'READ_ACTIVE_CALORIES_BURNED', 'READ_TOTAL_CALORIES_BURNED', 'READ_SLEEP', 'READ_MINDFULNESS', 'READ_EXERCISE']) expect(merged).toContain(p);
    expect(merged.filter((p) => p.startsWith('WRITE_'))).toEqual([]);
  });

  it('plugin membawa layar alasan izin (Android 13) dan alias VIEW_PERMISSION_USAGE (Android 14+)', () => {
    expect(lib).toContain('androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE');
    expect(lib).toMatch(/android\.intent\.action\.VIEW_PERMISSION_USAGE[\s\S]*android\.intent\.category\.HEALTH_PERMISSIONS/);
    expect(lib).toContain('<package android:name="com.google.android.apps.healthdata" />');
  });

  it('plugin Health ikut dibangun ke proyek Android', () => {
    const settings = readFileSync(resolve(__dirname, '../android/capacitor.settings.gradle'), 'utf8');
    const build = readFileSync(resolve(__dirname, '../android/app/capacitor.build.gradle'), 'utf8');
    expect(settings).toContain("include ':capgo-capacitor-health'");
    expect(build).toContain("implementation project(':capgo-capacitor-health')");
  });
});
