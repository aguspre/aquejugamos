import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { useTheme, type ThemePreference } from '../../context/ThemeContext';

const OPTIONS: { value: ThemePreference; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'system', label: 'Sistema', icon: Monitor },
  { value: 'dark', label: 'Oscuro', icon: Moon },
];

interface ThemeToggleProps {
  /** `compact`: un único botón que rota claro → oscuro → sistema (header mobile); `full`: selector de 3 opciones. */
  variant?: 'compact' | 'full';
  className?: string;
}

export function ThemeToggle({
  variant = 'full',
  className = '',
}: ThemeToggleProps) {
  const { preference, setPreference } = useTheme();

  if (variant === 'compact') {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(preference) + 1) % order.length]!;
    const current = OPTIONS.find((o) => o.value === preference)!;
    const nextLabel = OPTIONS.find(
      (o) => o.value === next,
    )!.label.toLowerCase();
    const CurrentIcon = current.icon;
    return (
      <button
        type="button"
        onClick={() => setPreference(next)}
        aria-label={`Tema ${current.label.toLowerCase()}. Cambiar a ${nextLabel}`}
        title={`Tema ${current.label.toLowerCase()} (tocá para cambiar)`}
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink-muted transition hover:text-ink focus-visible:outline-2 focus-visible:outline-forest-600 ${className}`}
      >
        <CurrentIcon className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    );
  }

  // Patrón radiogroup: una sola parada de tab (opción activa) y flechas/Home/End para moverse
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = [
      'ArrowRight',
      'ArrowDown',
      'ArrowLeft',
      'ArrowUp',
      'Home',
      'End',
    ];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = OPTIONS.findIndex((o) => o.value === preference);
    const last = OPTIONS.length - 1;
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowRight' || event.key === 'ArrowDown'
            ? (index + 1) % OPTIONS.length
            : (index - 1 + OPTIONS.length) % OPTIONS.length;
    setPreference(OPTIONS[nextIndex]!.value);
    const radios =
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios[nextIndex]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Tema de la aplicación"
      onKeyDown={handleKeyDown}
      className={`inline-flex items-center gap-0.5 rounded-full border border-border bg-canvas-subtle p-0.5 ${className}`}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            aria-label={`Tema ${label.toLowerCase()}`}
            title={`Tema ${label.toLowerCase()}`}
            onClick={() => setPreference(value)}
            className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold transition focus-visible:outline-2 focus-visible:outline-forest-600 ${
              active
                ? 'bg-surface text-ink shadow-xs ring-1 ring-border-strong'
                : 'text-ink-subtle hover:text-ink'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
