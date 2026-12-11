import { Check, Copy, Dices, ShoppingCart, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SaleCondition } from '../../types/domain';
import { formatPrice, saleCartTotal, saleConditionLabel } from '../../utils/sale';
import { Sheet } from '../ui/Sheet';
import { WhatsAppIcon } from '../ui/WhatsAppIcon';
import { WHATSAPP_BUTTON_CLASS } from './SaleCartFab';

export interface SaleCartEntry {
  gameId: string;
  title: string;
  price: number | null;
  currency: string;
  condition: SaleCondition | null;
  thumbnailUrl: string | null;
}

interface SaleCartSheetProps {
  open: boolean;
  onClose: () => void;
  ownerName: string;
  entries: SaleCartEntry[];
  message: string;
  /** Link wa.me con el pedido; null si el dueño no muestra su teléfono. */
  whatsappUrl: string | null;
  onRemove: (gameId: string) => void;
  onClear: () => void;
}

type CopyStatus = 'idle' | 'copied' | 'manual';

function Thumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-canvas-subtle">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Dices className="h-5 w-5 text-ink-subtle/60" aria-hidden="true" />
      )}
    </span>
  );
}

export function SaleCartSheet({
  open,
  onClose,
  ownerName,
  entries,
  message,
  whatsappUrl,
  onRemove,
  onClear,
}: SaleCartSheetProps) {
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const clearButtonRef = useRef<HTMLButtonElement>(null);
  const cancelClearRef = useRef<HTMLButtonElement>(null);
  const confirmMountedRef = useRef(false);
  /** Siempre montado: sirve para encontrar el panel del diálogo y mover el foco. */
  const anchorRef = useRef<HTMLSpanElement>(null);

  const focusPanel = () => {
    anchorRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
  };

  // El botón "Quitar" que se tocó desaparece: el foco pasa al ítem siguiente
  // (o al anterior), y si no queda ninguno, al panel.
  const removeEntry = (index: number) => {
    const neighbour = entries[index + 1] ?? entries[index - 1];
    onRemove(entries[index]!.gameId);
    requestAnimationFrame(() => {
      const next = neighbour
        ? anchorRef.current
            ?.closest('[role="dialog"]')
            ?.querySelector<HTMLElement>(`[data-remove-id="${CSS.escape(neighbour.gameId)}"]`)
        : null;
      if (next) next.focus();
      else focusPanel();
    });
  };

  // El estado de "copiado" deja de valer si cambia el mensaje o se reabre la hoja.
  useEffect(() => {
    setCopyStatus('idle');
  }, [message, open]);

  useEffect(() => {
    if (!open) {
      setConfirmingClear(false);
      setShowMessage(false);
    }
  }, [open]);

  // El botón que se tocó desaparece al pedir confirmación (y vuelve al cancelar):
  // movemos el foco para que no se pierda.
  useEffect(() => {
    if (confirmingClear) {
      confirmMountedRef.current = true;
      cancelClearRef.current?.focus();
    } else if (confirmMountedRef.current) {
      confirmMountedRef.current = false;
      clearButtonRef.current?.focus();
    }
  }, [confirmingClear]);

  const { label: totalLabel, unpriced } = saleCartTotal(entries);
  const isEmpty = entries.length === 0;
  // Sin WhatsApp, el mensaje es la salida principal: siempre visible.
  const messageVisible = !whatsappUrl || showMessage;

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopyStatus('copied');
    } catch {
      // Sin permiso de portapapeles (o contexto no seguro): dejamos el texto seleccionado.
      setShowMessage(true);
      setCopyStatus('manual');
      requestAnimationFrame(() => {
        messageRef.current?.focus();
        messageRef.current?.select();
      });
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow={`Catálogo de ${ownerName}`}
      title="Tu carrito"
      footer={
        isEmpty ? undefined : (
          <div className="space-y-2">
            {whatsappUrl ? (
              <>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold shadow-xs transition ${WHATSAPP_BUTTON_CLASS}`}
                >
                  <WhatsAppIcon className="h-5 w-5" />
                  Enviar pedido por WhatsApp
                  <span className="sr-only">(se abre en una pestaña nueva)</span>
                </a>
                <button
                  type="button"
                  onClick={() => void copyMessage()}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-ink-muted hover:bg-canvas-subtle hover:text-ink transition"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copiar mensaje
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void copyMessage()}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 px-4 text-sm font-bold text-white shadow-xs hover:bg-forest-700 transition"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copiar mensaje
              </button>
            )}
            <p role="status" className="min-h-4 text-center text-xs font-semibold text-forest-600">
              {copyStatus === 'copied' ? (
                <span className="inline-flex items-center gap-1">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ¡Mensaje copiado!
                  {whatsappUrl ? '' : ` Pegáselo a ${ownerName}.`}
                </span>
              ) : copyStatus === 'manual' ? (
                <span className="text-ink-muted">
                  No pudimos copiarlo solos: el mensaje quedó seleccionado, copialo a mano.
                </span>
              ) : null}
            </p>
          </div>
        )
      }
    >
      <span ref={anchorRef} hidden />
      {isEmpty ? (
        <div className="py-8 text-center space-y-2">
          <ShoppingCart className="mx-auto h-8 w-8 text-ink-subtle" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink">Tu carrito está vacío</p>
          <p className="text-xs text-ink-muted">
            Agregá los juegos que te interesen desde el catálogo.
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border/70" aria-label="Juegos en el carrito">
            {entries.map((entry, index) => {
              const price = formatPrice(entry.price, entry.currency);
              const condition = saleConditionLabel(entry.condition);
              return (
                <li key={entry.gameId} className="flex items-center gap-3 py-2.5 first:pt-0">
                  <Thumb src={entry.thumbnailUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold leading-snug text-ink">{entry.title}</p>
                    <p className="text-xs text-ink-muted num-tabular">
                      {price ?? 'Precio a consultar'}
                      {condition ? ` · ${condition}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeEntry(index)}
                    data-remove-id={entry.gameId}
                    aria-label={`Quitar ${entry.title} del carrito`}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-canvas-subtle hover:text-terracotta-600 transition"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between gap-3 rounded-2xl bg-canvas-subtle px-4 py-3">
            <span className="text-sm font-semibold text-ink-muted">
              {entries.length} {entries.length === 1 ? 'juego' : 'juegos'}
            </span>
            <span className="text-right text-base font-extrabold text-ink num-tabular">
              {totalLabel ?? 'Precio a consultar'}
              {totalLabel && unpriced > 0 && (
                <span className="block text-xs font-semibold text-ink-muted">
                  +{unpriced} a consultar
                </span>
              )}
            </span>
          </div>

          {whatsappUrl && (
            <button
              type="button"
              onClick={() => setShowMessage((prev) => !prev)}
              aria-expanded={showMessage}
              aria-controls={showMessage ? 'sale-cart-message' : undefined}
              className="inline-flex min-h-11 items-center text-xs font-semibold text-forest-700 hover:underline"
            >
              {showMessage ? 'Ocultar el mensaje' : 'Ver el mensaje que se va a enviar'}
            </button>
          )}
          {messageVisible && (
            <div className="space-y-1.5">
              {!whatsappUrl && (
                <p className="text-xs text-ink-muted">
                  {ownerName} no tiene WhatsApp visible en su catálogo. Copiá este mensaje y
                  enviáselo por donde te pasó el link.
                </p>
              )}
              <label htmlFor="sale-cart-message" className="sr-only">
                Mensaje para {ownerName}
              </label>
              <textarea
                id="sale-cart-message"
                ref={messageRef}
                readOnly
                value={message}
                rows={Math.min(10, message.split('\n').length + 1)}
                className="w-full resize-none rounded-xl border border-border bg-canvas/70 px-3.5 py-2.5 text-base sm:text-sm text-ink focus:border-forest-600 focus:outline-none"
              />
            </div>
          )}

          <div className="flex justify-end">
            {confirmingClear ? (
              <div className="flex items-center gap-2" role="group" aria-label="Confirmar vaciar carrito">
                <span className="text-xs font-semibold text-ink-muted">¿Vaciar el carrito?</span>
                <button
                  type="button"
                  onClick={() => {
                    confirmMountedRef.current = false;
                    onClear();
                    setConfirmingClear(false);
                    requestAnimationFrame(focusPanel);
                  }}
                  className="inline-flex min-h-11 items-center rounded-lg bg-terracotta-600 px-3 text-xs font-bold text-white hover:bg-terracotta-700 transition"
                >
                  Sí, vaciar
                </button>
                <button
                  ref={cancelClearRef}
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  className="inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-semibold text-ink-muted hover:bg-canvas-subtle transition"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                ref={clearButtonRef}
                type="button"
                onClick={() => setConfirmingClear(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-ink-muted hover:bg-canvas-subtle hover:text-terracotta-600 transition"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Vaciar carrito
              </button>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
