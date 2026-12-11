import {
  Check,
  Copy,
  ExternalLink,
  // Íconos de marca: deprecados en lucide (se quitan en v1); reemplazar si se actualiza.
  Facebook,
  Link2,
  Link2Off,
  Loader2,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { shareApi } from '../../api/endpoints';
import { useAuth } from '../../context/AuthContext';
import type { ShareKind } from '../../types/domain';
import { buildPublicShareUrl, type ShareLinkFormat } from '../../utils/sale';

interface ShareLinkPanelProps {
  kind: ShareKind;
  /** Texto de la tarjeta según la sección. */
  title: string;
  description: string;
  /** Texto que acompaña al link al compartir (WhatsApp, etc.). */
  shareText: string;
}

/**
 * Link público propio de la sección (catálogo de venta o wishlist):
 * crear, copiar, compartir, regenerar (invalida el anterior) o desactivar.
 */
export function ShareLinkPanel({ kind, title, description, shareText }: ShareLinkPanelProps) {
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<ShareLinkFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingAction, setPendingAction] = useState<'rotate' | 'disable' | null>(null);
  const { isAuthenticated, backendUser } = useAuth();
  const ready = isAuthenticated && Boolean(backendUser);

  useEffect(() => {
    // Sin sesión lista el request saldría sin token: esperar para no mostrar
    // "Crear link" (que regeneraría y rompería el link ya compartido).
    if (!ready) return;
    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);
    void shareApi
      .get()
      .then(({ links }) => {
        if (!cancelled) setToken(links[kind]);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, ready, reloadKey]);

  const urlFor = (format: ShareLinkFormat) => (token ? buildPublicShareUrl(kind, token, format) : null);
  // Se muestra el link compacto; el de Facebook es el mismo con ?formato=completo.
  const url = urlFor('compact');
  // wa.me abre la app en el celu y WhatsApp Web en la compu.
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url ?? ''}`)}`;

  const run = async (
    kind_: 'rotate' | 'disable',
    action: () => Promise<void>,
    fallback: string,
  ) => {
    setBusy(true);
    setPendingAction(kind_);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fallback);
    } finally {
      setBusy(false);
      setPendingAction(null);
    }
  };

  const createOrRotate = () =>
    run('rotate', async () => {
      const result = await shareApi.rotate(kind);
      setToken(result.token);
      setConfirmRotate(false);
    }, 'No se pudo generar el link.');

  const disable = () =>
    run('disable', async () => {
      await shareApi.disable(kind);
      setToken(null);
      setConfirmRotate(false);
    }, 'No se pudo desactivar el link.');

  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  const copy = async (format: ShareLinkFormat) => {
    const url = urlFor(format);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(format);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      setError(
        format === 'full'
          ? `No se pudo copiar. Copiá este link a mano: ${url}`
          : 'No se pudo copiar. Mantené presionado el link para copiarlo.',
      );
    }
  };

  return (
    <section
      aria-labelledby={`share-${kind}-title`}
      className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
          <Link2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 id={`share-${kind}-title`} className="text-sm font-bold text-ink">
            {title}
          </h2>
          <p className="text-xs text-ink-muted">{description}</p>
        </div>
      </div>

      {loading || !ready ? (
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Cargando link…
        </div>
      ) : loadFailed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold text-terracotta-700">No pudimos cargar tu link.</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas-subtle"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      ) : url ? (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1 rounded-xl border border-border bg-canvas py-1 pl-3 pr-1">
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink num-tabular" title={url}>
              {url.replace(/^https?:\/\//, '')}
            </span>
            <button
              type="button"
              onClick={() => void copy('compact')}
              aria-label="Copiar link"
              title="Copiar link"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-canvas-subtle hover:text-ink"
            >
              {copied === 'compact' ? (
                <Check className="h-4 w-4 text-forest-600" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              aria-label="Abrir el link público en otra pestaña"
              title="Abrir"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-canvas-subtle hover:text-ink"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-forest-600 px-3 text-sm font-bold text-white hover:bg-forest-700 transition"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Compartir por WhatsApp
              <span className="sr-only"> (se abre en otra pestaña o en la app)</span>
            </a>
            <button
              type="button"
              onClick={() => void copy('full')}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-bold text-ink hover:bg-canvas-subtle transition"
            >
              {copied === 'full' ? (
                <Check className="h-4 w-4 text-forest-600" aria-hidden="true" />
              ) : (
                <Facebook className="h-4 w-4" aria-hidden="true" />
              )}
              {copied === 'full' ? '¡Copiado!' : 'Copiar para Facebook'}
            </button>
          </div>
          <p className="text-xs text-ink-muted">
            {copied === 'full'
              ? 'Pegalo en tu publicación de Facebook.'
              : 'El de Facebook es el mismo link con una vista previa más grande, ideal para publicaciones y otras redes.'}
          </p>
          <span className="sr-only" aria-live="polite">
            {copied === 'full'
              ? 'Link para Facebook copiado'
              : copied === 'compact'
                ? 'Link copiado'
                : ''}
          </span>

          {confirmRotate ? (
            <div className="rounded-xl border border-ochre-100 bg-ochre-50 p-3 space-y-2.5">
              <p className="text-xs font-semibold text-ochre-700">
                ¿Qué querés hacer con el link actual? Quien lo tenga dejará de poder verlo.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRotate(false)}
                  className="min-h-11 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink-muted"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void disable()}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-terracotta-200 bg-surface px-3 text-xs font-bold text-terracotta-700"
                >
                  {pendingAction === 'disable' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Dejar de compartir
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void createOrRotate()}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-forest-600 px-3 text-xs font-bold text-white hover:bg-forest-700"
                >
                  {pendingAction === 'rotate' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Generar uno nuevo
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRotate(true)}
              className="min-h-11 text-xs font-semibold text-ink-subtle underline-offset-2 hover:text-ink hover:underline"
            >
              Regenerar o desactivar el link
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void createOrRotate()}
          className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-forest-600 px-4 text-sm font-bold text-white hover:bg-forest-700 disabled:opacity-70 transition"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Link2 className="h-4 w-4" aria-hidden="true" />
          )}
          Crear link público
        </button>
      )}

      {error && (
        <p role="alert" className="text-xs font-semibold text-terracotta-700">
          {error}
        </p>
      )}
    </section>
  );
}
