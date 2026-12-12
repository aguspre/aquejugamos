import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Uniwind } from 'uniwind';

/** Igual que la web: claro, oscuro o el del sistema. */
export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'aquejugamos_theme';
let preference: ThemePreference = 'system';
const listeners = new Set<() => void>();

function apply(next: ThemePreference) {
  preference = next;
  Uniwind.setTheme(next);
  listeners.forEach((l) => l());
}

/** Lee la preferencia guardada al abrir la app. */
export async function loadThemePreference(): Promise<void> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  if (stored === 'light' || stored === 'dark' || stored === 'system') apply(stored);
}

export function setThemePreference(next: ThemePreference): void {
  apply(next);
  void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => preference,
  );
}
