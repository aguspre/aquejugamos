import { useEffect } from 'react';

/**
 * Aviso de una pantalla a otra al navegar (como `location.state.notice` en la web).
 * Vive en memoria y no en la URL: así un link externo (aquejugamos://…?notice=…)
 * no puede mostrar un texto cualquiera como si fuera de la app.
 */
type Target = 'hub' | `session:${string}`;

const pending = new Map<Target, string>();
const listeners = new Set<() => void>();

export function setFlashNotice(target: Target, message: string): void {
  pending.set(target, message);
  listeners.forEach((l) => l());
}

/** Llama a `onNotice` con el aviso pendiente para `target` (ya montada o al montarse) y lo borra. */
export function useFlashNotice(target: Target, onNotice: (message: string) => void): void {
  useEffect(() => {
    const check = () => {
      const message = pending.get(target);
      if (message === undefined) return;
      pending.delete(target);
      onNotice(message);
    };
    check();
    listeners.add(check);
    return () => {
      listeners.delete(check);
    };
    // onNotice es un setState estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
}
