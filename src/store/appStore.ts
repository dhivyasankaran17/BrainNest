import { create } from 'zustand';
import * as repo from '../db/repo';
import { loadHealthPrefs, saveHealthPrefs } from '../db/healthRepo';
import type { GapPrompt } from '../health/gapPrompts';
import { DEFAULT_PREFS, type HealthPrefs } from '../health/prefs';
import { getApiKey } from '../lib/secrets';
import type { CreatedRef, SortingMode } from '../lib/sorter';

export type DataMode = 'local' | 'sync';

export type Settings = {
  onboarded: boolean;
  dataMode: DataMode;
  sortingMode: SortingMode;
};

const DEFAULTS: Settings = { onboarded: false, dataMode: 'local', sortingMode: 'ai' };

export type Review = {
  captureId: string;
  refs: CreatedRef[];
  undone: string[];
  pendingCount: number;
};

type State = {
  ready: boolean;
  loadError: string | null;
  settings: Settings;
  hasApiKey: boolean;
  /** Bumped after any write so screens know to reload. */
  version: number;
  review: Review | null;
  health: HealthPrefs;
  /** Follow-up questions shown after a capture (max three). */
  prompts: GapPrompt[];

  load: () => Promise<void>;
  updateHealth: (p: Partial<HealthPrefs>) => Promise<void>;
  setPrompts: (p: GapPrompt[]) => void;
  updateSettings: (p: Partial<Settings>) => Promise<void>;
  refreshApiKey: () => Promise<void>;
  bump: () => void;
  setReview: (r: Review | null) => void;
  markUndone: (id: string) => void;
  relabel: (id: string, label: string) => void;
};

function fromRaw(raw: Record<string, string>): Settings {
  const mode = raw.sortingMode;
  return {
    onboarded: raw.onboarded === '1',
    dataMode: raw.dataMode === 'sync' ? 'sync' : 'local',
    sortingMode: mode === 'rules' || mode === 'manual' ? mode : 'ai',
  };
}

export const useApp = create<State>((set, get) => ({
  ready: false,
  loadError: null,
  settings: DEFAULTS,
  hasApiKey: false,
  version: 0,
  review: null,
  health: DEFAULT_PREFS,
  prompts: [],

  load: async () => {
    try {
      const raw = await repo.getAllSettings();
      let hasApiKey = false;
      try {
        hasApiKey = !!(await getApiKey());
      } catch {
        hasApiKey = false;
      }
      const health = await loadHealthPrefs();
      set({ settings: fromRaw(raw), hasApiKey, health, ready: true, loadError: null });
    } catch (e) {
      set({ ready: true, loadError: (e as Error)?.message ?? String(e) });
    }
  },

  updateSettings: async (p) => {
    const next = { ...get().settings, ...p };
    if (p.onboarded !== undefined) await repo.setSetting('onboarded', p.onboarded ? '1' : '0');
    if (p.dataMode !== undefined) await repo.setSetting('dataMode', p.dataMode);
    if (p.sortingMode !== undefined) await repo.setSetting('sortingMode', p.sortingMode);
    set({ settings: next });
  },

  refreshApiKey: async () => {
    set({ hasApiKey: !!(await getApiKey().catch(() => null)) });
  },

  updateHealth: async (p) => {
    await saveHealthPrefs(p);
    set((s) => ({ health: { ...s.health, ...p } }));
  },
  setPrompts: (prompts) => set({ prompts }),

  bump: () => set((s) => ({ version: s.version + 1 })),
  setReview: (review) => set({ review }),
  markUndone: (id) =>
    set((s) => (s.review ? { review: { ...s.review, undone: [...s.review.undone, id] } } : {})),
  relabel: (id, label) =>
    set((s) =>
      s.review
        ? { review: { ...s.review, refs: s.review.refs.map((r) => (r.id === id ? { ...r, label } : r)) } }
        : {},
    ),
}));
