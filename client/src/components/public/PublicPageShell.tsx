import { Dices } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../ui/ThemeToggle';

/** Marco de las páginas públicas compartibles (sin AppShell ni sesión). */
export function PublicPageShell({
  children,
  bottomInset = false,
}: {
  children: ReactNode;
  /** Deja lugar al final de la página para un botón flotante (no tapa el footer). */
  bottomInset?: boolean;
}) {
  return (
    <div
      className={`flex min-h-dvh flex-col bg-canvas text-ink ${
        bottomInset ? 'pb-[calc(5rem+env(safe-area-inset-bottom))]' : ''
      }`}
    >
      <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-600 text-white">
              <Dices className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-display text-base font-semibold tracking-tight">
              ¿A qué jugamos?
            </span>
          </Link>
          <ThemeToggle variant="compact" />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {children}
      </main>
      <footer className="border-t border-border bg-surface/70">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-2 px-4 py-6 text-center sm:flex-row sm:justify-between sm:text-left">
          <p className="text-xs text-ink-muted">
            Armá tu ludoteca, tu wishlist y tu catálogo de venta en ¿A qué jugamos?
          </p>
          <Link
            to="/welcome"
            className="inline-flex min-h-10 items-center rounded-xl bg-forest-600 px-4 text-xs font-bold text-white hover:bg-forest-700"
          >
            Crear mi cuenta gratis
          </Link>
        </div>
      </footer>
    </div>
  );
}

export function PublicState({ title, description }: { title: string; description: string }) {
  return (
    <div className="mx-auto max-w-md rounded-3xl border border-border bg-surface px-6 py-12 text-center space-y-2 shadow-[var(--shadow-card)]">
      <h1 className="font-display text-xl font-semibold text-ink">{title}</h1>
      <p className="text-sm text-ink-muted">{description}</p>
    </div>
  );
}
