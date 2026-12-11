import { Gift, Library, Tag } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const SECTIONS = [
  { to: '/library', label: 'Mis juegos', icon: Library, end: true },
  { to: '/library/wishlist', label: 'Wishlist', icon: Gift, end: false },
  { to: '/library/sale', label: 'En venta', icon: Tag, end: false },
] as const;

/** Navegación entre las secciones de la ludoteca (cada una con su URL propia). */
export function LibrarySectionNav() {
  return (
    <nav
      aria-label="Secciones de la ludoteca"
      className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-canvas-subtle p-1"
    >
      {SECTIONS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-bold transition ${
              isActive
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`
          }
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
