import { ShoppingCart } from 'lucide-react';
import { WhatsAppIcon } from '../ui/WhatsAppIcon';

/** Verde de WhatsApp oscurecido para que el texto blanco tenga contraste AA. */
export const WHATSAPP_BUTTON_CLASS = 'bg-[#0f7a6e] text-white hover:bg-[#0b6459]';

const fabBase =
  'fixed right-4 z-30 bottom-[max(1rem,env(safe-area-inset-bottom))] inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-bold shadow-[var(--shadow-floating)] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-forest-600 focus-visible:ring-offset-canvas';

interface SaleCartFabProps {
  count: number;
  onOpenCart: () => void;
  /** Link wa.me con un saludo genérico (solo si el dueño muestra su teléfono). */
  greetingUrl: string | null;
}

/**
 * Botón flotante del catálogo: con juegos en el carrito abre el carrito; con el
 * carrito vacío y el teléfono del dueño visible, abre WhatsApp con un saludo.
 */
export function SaleCartFab({ count, onOpenCart, greetingUrl }: SaleCartFabProps) {
  if (count > 0) {
    return (
      <button
        type="button"
        onClick={onOpenCart}
        data-sale-fab=""
        aria-label={`Ver carrito (${count} ${count === 1 ? 'juego' : 'juegos'})`}
        className={`${fabBase} bg-forest-600 text-white hover:bg-forest-700`}
      >
        <ShoppingCart className="h-5 w-5" aria-hidden="true" />
        <span>Ver carrito</span>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-surface px-1.5 text-xs font-extrabold text-ink num-tabular">
          {count}
        </span>
      </button>
    );
  }

  if (!greetingUrl) return null;

  return (
    <a
      href={greetingUrl}
      data-sale-fab=""
      target="_blank"
      rel="noopener noreferrer"
      className={`${fabBase} ${WHATSAPP_BUTTON_CLASS}`}
    >
      <WhatsAppIcon className="h-5 w-5" />
      <span>Escribir por WhatsApp</span>
      <span className="sr-only">(se abre en una pestaña nueva)</span>
    </a>
  );
}
