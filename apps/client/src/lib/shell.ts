import { createContext, useContext } from 'react';
import type { Habit } from '@habit/core';
import type { Route } from '../App';

/** Yang dimiliki kerangka aplikasi dan dipakai layar mana pun: pindah layar, membuka rincian, menambah, mencari. */
export interface ShellApi {
  /** Buka rincian kebiasaan. `from` = kartu yang diketuk, tempat halaman rincian tumbuh di HP. */
  openHabit: (id: string, from?: Element | null) => void;
  /** Kebiasaan di panel kanan (hanya layar lebar). */
  picked: string | null;
  editHabit: (h: Habit) => void;
  openAdd: () => void;
  openSearch: () => void;
  openAlerts: () => void;
  alerts: number;
  go: (r: Route, sub?: string) => void;
}

const nothing = () => undefined;
export const Shell = createContext<ShellApi>({ openHabit: nothing, picked: null, editHabit: nothing, openAdd: nothing, openSearch: nothing, openAlerts: nothing, alerts: 0, go: nothing });
export const useShell = () => useContext(Shell);
