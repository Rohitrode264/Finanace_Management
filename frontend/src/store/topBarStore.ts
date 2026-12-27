import { create } from 'zustand';
import type { ReactNode } from 'react';

export interface TopBarConfig {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  pathname?: string;
}

interface TopBarState {
  config: TopBarConfig;
  setConfig: (config: TopBarConfig) => void;
  reset: () => void;
}

export const useTopBarStore = create<TopBarState>((set) => ({
  config: {},
  setConfig: (config) =>
    set({
      config: {
        ...config,
        pathname: config.pathname ?? (typeof window !== 'undefined' ? window.location.pathname : undefined),
      },
    }),
  reset: () => set({ config: {} }),
}));
