import { addDays, today } from '@habit/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { commit } from '../src/lib/checkin';
import { actions, getState, resetStore } from '../src/lib/store';

const T = today();
const root = document.documentElement;

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('Gaya tampilan', () => {
  it('bawaannya Tenang; Ceria dipilih di Pengaturan, dan aksen berlaku lagi setelah kembali', async () => {
    actions.setSettings({ onboarded: true, accent: 'ocean' });
    location.hash = '#pengaturan';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ceria' }));
    expect(root.dataset.look).toBe('ceria');
    expect(root.dataset.accent).toBeUndefined();
    expect(screen.queryByText('Warna aksen')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tenang' }));
    expect(root.dataset.look).toBeUndefined();
    expect(root.dataset.accent).toBe('ocean');
    expect(screen.getByText('Warna aksen')).toBeTruthy();
  });

  it('ikut sinkron; perangkat versi lama yang tidak mengirimnya tidak mengubahnya', () => {
    actions.setSettings({ look: 'ceria' });
    const doc = actions.prefsDoc();
    expect(doc.data.look).toBe('ceria');
    const { look: _look, ...old } = doc.data;
    actions.applyRemotePrefs({ ...doc, data: { ...old, name: 'Ayu' }, updatedAt: doc.updatedAt + 1000 });
    expect(getState().settings).toMatchObject({ name: 'Ayu', look: 'ceria' });
    actions.applyRemotePrefs({ ...doc, data: { ...doc.data, look: 'tenang' }, updatedAt: doc.updatedAt + 2000 });
    expect(getState().settings.look).toBe('tenang');
  });

  it('streak tampil di stiker hanya pada Ceria, tanpa diulang di kalimat', async () => {
    const h = actions.addHabit({ name: 'Minum air', icon: 'water', color: '#2563eb', category: '', kind: 'build', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: null, startDate: addDays(T, -5) });
    for (let i = 1; i <= 3; i++) commit(h, addDays(T, -i), 1, h.name);
    actions.setSettings({ onboarded: true });
    render(<App />);
    expect(await screen.findByText('3 hari beruntun')).toBeTruthy();
    expect(document.querySelector('.sticker')).toBeNull();
    act(() => actions.setSettings({ look: 'ceria' }));
    expect(screen.queryByText('3 hari beruntun')).toBeNull();
    expect(document.querySelector('.hero .sticker')!.textContent).toBe('3hari beruntun');
  });
});
