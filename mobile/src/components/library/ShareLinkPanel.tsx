import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Check, Copy, ExternalLink, Link2, Link2Off, RefreshCw } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { useAuth } from '@/context/auth';
import { ApiError } from '@/core/api/client';
import { shareApi } from '@/core/api/endpoints';
import type { ShareKind } from '@/core/types/domain';
import { buildPublicShareUrl, type ShareLinkFormat } from '@/core/utils/sale';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';
import { FacebookIcon, WhatsAppIcon } from '../ui/BrandIcons';

interface ShareLinkPanelProps {
  kind: ShareKind;
  title: string;
  description: string;
  shareText: string;
}

/** Link público propio (venta o wishlist): crear, copiar, compartir, regenerar o desactivar. */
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
  const { backendUser } = useAuth();
  const ready = Boolean(backendUser);

  useEffect(() => {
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
  const url = urlFor('compact');

  const run = async (k: 'rotate' | 'disable', action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setPendingAction(k);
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
    run(
      'rotate',
      async () => {
        const result = await shareApi.rotate(kind);
        setToken(result.token);
        setConfirmRotate(false);
      },
      'No se pudo generar el link.',
    );

  const disable = () =>
    run(
      'disable',
      async () => {
        await shareApi.disable(kind);
        setToken(null);
        setConfirmRotate(false);
      },
      'No se pudo desactivar el link.',
    );

  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  const copy = async (format: ShareLinkFormat) => {
    const target = urlFor(format);
    if (!target) return;
    try {
      await Clipboard.setStringAsync(target);
      setCopied(format);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      setError(`No se pudo copiar. Copiá este link a mano: ${target}`);
    }
  };

  const shareWhatsApp = async () => {
    const text = `${shareText} ${url ?? ''}`;
    // wa.me abre la app de WhatsApp (o la web si no está); si falla, el menú de compartir del celu.
    try {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
    } catch {
      await Share.share({ message: text }).catch(() => undefined);
    }
  };

  return (
    <View className="gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <View className="flex-row items-start gap-3">
        <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest-50">
          <Icon icon={Link2} className="h-5 w-5 text-forest-700" />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text accessibilityRole="header" className="text-sm font-bold text-ink">
            {title}
          </Text>
          <Text className="text-xs text-ink-muted">{description}</Text>
        </View>
      </View>

      {loading || !ready ? (
        <View className="flex-row items-center gap-2">
          <Spinner className="h-4 w-4 text-ink-muted" />
          <Text className="text-xs font-semibold text-ink-muted">Cargando link…</Text>
        </View>
      ) : loadFailed ? (
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-xs font-semibold text-terracotta-700">No pudimos cargar tu link.</Text>
          <Press onPress={() => setReloadKey((k) => k + 1)} className="min-h-11 flex-row items-center gap-1.5 rounded-xl border border-border bg-surface px-3">
            <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-ink" />
            <Text className="text-xs font-bold text-ink">Reintentar</Text>
          </Press>
        </View>
      ) : url ? (
        <View className="gap-2.5">
          <View className="flex-row items-center gap-1 rounded-xl border border-border bg-canvas py-1 pl-3 pr-1">
            <Text selectable className="min-w-0 flex-1 text-xs font-semibold text-ink" numberOfLines={1}>
              {url.replace(/^https?:\/\//, '')}
            </Text>
            <Press onPress={() => void copy('compact')} accessibilityLabel="Copiar link" className="h-11 w-11 shrink-0 items-center justify-center rounded-lg">
              <Icon icon={copied === 'compact' ? Check : Copy} className={copied === 'compact' ? 'h-4 w-4 text-forest-600' : 'h-4 w-4 text-ink-muted'} />
            </Press>
            <Press
              onPress={() => void WebBrowser.openBrowserAsync(url)}
              accessibilityLabel="Abrir el link público"
              className="h-11 w-11 shrink-0 items-center justify-center rounded-lg"
            >
              <Icon icon={ExternalLink} className="h-4 w-4 text-ink-muted" />
            </Press>
          </View>
          <Press onPress={() => void shareWhatsApp()} className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-3">
            <WhatsAppIcon className="h-4 w-4 text-white" />
            <Text className="text-sm font-bold text-white">Compartir por WhatsApp</Text>
          </Press>
          <Press onPress={() => void copy('full')} className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3">
            {copied === 'full' ? <Icon icon={Check} className="h-4 w-4 text-forest-600" /> : <FacebookIcon className="h-4 w-4 text-ink" />}
            <Text className="text-sm font-bold text-ink">{copied === 'full' ? '¡Copiado!' : 'Copiar para Facebook'}</Text>
          </Press>
          <Text className="text-xs text-ink-muted" accessibilityLiveRegion="polite">
            {copied === 'full'
              ? 'Pegalo en tu publicación de Facebook.'
              : 'El de Facebook es el mismo link con una vista previa más grande, ideal para publicaciones y otras redes.'}
          </Text>
          {confirmRotate ? (
            <View className="gap-2.5 rounded-xl border border-ochre-100 bg-ochre-50 p-3">
              <Text className="text-xs font-semibold text-ochre-700">¿Qué querés hacer con el link actual? Quien lo tenga dejará de poder verlo.</Text>
              <View className="flex-row flex-wrap justify-end gap-2">
                <Press disabled={busy} onPress={() => setConfirmRotate(false)} className="min-h-11 items-center justify-center rounded-lg border border-border bg-surface px-3">
                  <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
                </Press>
                <Press
                  disabled={busy}
                  onPress={() => void disable()}
                  className="min-h-11 flex-row items-center gap-1.5 rounded-lg border border-terracotta-200 bg-surface px-3"
                >
                  {pendingAction === 'disable' ? (
                    <Spinner className="h-3.5 w-3.5 text-terracotta-700" />
                  ) : (
                    <Icon icon={Link2Off} className="h-3.5 w-3.5 text-terracotta-700" />
                  )}
                  <Text className="text-xs font-bold text-terracotta-700">Dejar de compartir</Text>
                </Press>
                <Press disabled={busy} onPress={() => void createOrRotate()} className="min-h-11 flex-row items-center gap-1.5 rounded-lg bg-fill-forest px-3">
                  {pendingAction === 'rotate' ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-white" />}
                  <Text className="text-xs font-bold text-white">Generar uno nuevo</Text>
                </Press>
              </View>
            </View>
          ) : (
            <Press onPress={() => setConfirmRotate(true)} className="min-h-11 items-center justify-center">
              <Text className="text-xs font-semibold text-ink-subtle">Regenerar o desactivar el link</Text>
            </Press>
          )}
        </View>
      ) : (
        <Press disabled={busy} onPress={() => void createOrRotate()} className="min-h-11 w-full flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-4">
          {busy ? <Spinner className="h-4 w-4 text-white" /> : <Icon icon={Link2} className="h-4 w-4 text-white" />}
          <Text className="text-sm font-bold text-white">Crear link público</Text>
        </Press>
      )}

      {error ? (
        <Text accessibilityRole="alert" className="text-xs font-semibold text-terracotta-700">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
