import { CheckCircle2, CloudOff, Mail, Phone, Server, Store, UserRound, Bell, LogOut, Palette } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Page } from '@/components/layout/Page';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { UserAvatar } from '@/components/ui/UserAvatar';
import type { AuthUserResponse } from '@aquejugamos/shared/api-types';
import { useAuth } from '@/context/auth';
import { ApiError } from '@/core/api/client';
import { useAppState } from '@/core/context/AppStateContext';
import { API_URL } from '@/lib/config';
import {
  discardOutboxItem,
  flushOutbox,
  retryOutboxItem,
  useOutbox,
  type OutboxItem,
} from '@/lib/offline/outbox';
import { registerForPush } from '@/lib/push';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 80;
// Mismo formato que valida el backend (E.164): + código de país y 8 a 15 dígitos.
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

const STATUS_LABEL: Record<string, string> = {
  owned: 'Lo tengo',
  want_to_play: 'Quiero jugar',
  previously_owned: 'Lo tuve',
  wishlist: 'Wishlist',
};

function normalizePhone(value: string): string {
  return value.replace(/[\s\-().]/g, '');
}

function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < NAME_MIN_LENGTH) return `El nombre debe tener al menos ${NAME_MIN_LENGTH} caracteres.`;
  if (trimmed.length > NAME_MAX_LENGTH) return `El nombre puede tener hasta ${NAME_MAX_LENGTH} caracteres.`;
  return null;
}

function validatePhone(value: string): string | null {
  const normalized = normalizePhone(value);
  if (!normalized) return null;
  if (!normalized.startsWith('+')) return 'Agregá el código de país, por ejemplo +54 9 11 1234 5678.';
  if (!E164_PATTERN.test(normalized)) return 'Revisá el número: solo dígitos, con código de país (8 a 15 dígitos).';
  return null;
}

function formatMemberSince(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
}

function describeSaveError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)) {
      const first = error.details[0] as { message?: unknown } | undefined;
      if (typeof first?.message === 'string') return first.message;
    }
    return error.message;
  }
  return 'No se pudo guardar tu perfil. Intentá de nuevo.';
}

const inputClass =
  'min-h-11 w-full rounded-xl border border-border bg-canvas/70 px-3.5 text-base font-semibold text-ink';

function FieldLabel({ icon, children }: { icon: typeof Mail; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <Icon icon={icon} className="h-3.5 w-3.5 text-ink-subtle" />
      <Text className="text-xs font-bold text-ink">{children}</Text>
    </View>
  );
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <View className={cx('rounded-3xl border border-border bg-surface p-5 shadow-sm', className)}>{children}</View>;
}

function SectionTitle({ icon, children }: { icon: typeof Mail; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center gap-2">
      <Icon icon={icon} className="h-4 w-4 text-forest-600" />
      <Text className="font-display text-lg font-semibold text-ink">{children}</Text>
    </View>
  );
}

function ProfileForm({ user }: { user: AuthUserResponse }) {
  const { updateAccountProfile } = useAuth();
  const [name, setName] = useState(user.displayName);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [showOnSale, setShowOnSale] = useState(Boolean(user.showPhoneOnSale));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; attempt: string } | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const nameError = validateName(name);
  const phoneError = validatePhone(phone);
  const normalizedName = name.trim();
  const normalizedPhone = normalizePhone(phone) || null;
  const nameChanged = normalizedName !== user.displayName;
  const phoneChanged = normalizedPhone !== (user.phone ?? null);
  const canShowOnSale = Boolean(normalizedPhone) && !phoneError;
  const effectiveShowOnSale = canShowOnSale && showOnSale;
  const showOnSaleChanged = effectiveShowOnSale !== Boolean(user.showPhoneOnSale);
  const isDirty = nameChanged || phoneChanged || showOnSaleChanged;
  const currentAttempt = `${normalizedName}|${normalizedPhone ?? ''}|${effectiveShowOnSale}`;
  const saveError = !saving && error?.attempt === currentAttempt ? error.message : null;
  const nameInvalid = showErrors && Boolean(nameError);
  const phoneInvalid = showErrors && Boolean(phoneError);

  const onSave = async () => {
    if (!isDirty || saving) return;
    if (nameError || phoneError) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    try {
      const updated = await updateAccountProfile({
        ...(nameChanged ? { displayName: normalizedName } : {}),
        ...(phoneChanged ? { phone: normalizedPhone } : {}),
        ...(showOnSaleChanged ? { showPhoneOnSale: effectiveShowOnSale } : {}),
      });
      if (!updated) {
        setError({ message: 'Tu sesión expiró. Volvé a iniciar sesión para guardar los cambios.', attempt: currentAttempt });
        setSavedAt(null);
        return;
      }
      setName(updated.displayName);
      setPhone(updated.phone ?? '');
      setShowOnSale(Boolean(updated.showPhoneOnSale));
      setShowErrors(false);
      setError(null);
      setSavedAt(Date.now());
    } catch (err) {
      setError({ message: describeSaveError(err), attempt: currentAttempt });
      setSavedAt(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="gap-5">
      <View className={cx('gap-5', saving && 'opacity-70')} pointerEvents={saving ? 'none' : 'auto'}>
        <View className="gap-1.5">
          <FieldLabel icon={UserRound}>Nombre visible</FieldLabel>
          <Input
            value={name}
            onChangeText={setName}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="name"
            textContentType="name"
            accessibilityLabel="Nombre visible"
            className={cx(inputClass, nameInvalid && 'border-terracotta-500')}
          />
          {nameInvalid ? (
            <Text accessibilityRole="alert" className="text-xs font-semibold text-terracotta-700">{nameError}</Text>
          ) : (
            <Text className="text-xs text-ink-subtle">Así te ven en tus grupos, juntadas y links públicos de venta y wishlist.</Text>
          )}
        </View>

        <View className="gap-1.5">
          <View className="flex-row items-center gap-1.5">
            <Icon icon={Phone} className="h-3.5 w-3.5 text-ink-subtle" />
            <Text className="text-xs font-bold text-ink">Teléfono </Text>
            <Text className="-ml-1.5 text-xs font-medium text-ink-subtle">(opcional)</Text>
          </View>
          <Input
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            maxLength={40}
            placeholder="+54 9 11 1234 5678"
            accessibilityLabel="Teléfono (opcional)"
            className={cx(inputClass, 'tabular-nums', phoneInvalid && 'border-terracotta-500')}
          />
          {phoneInvalid ? (
            <Text accessibilityRole="alert" className="text-xs font-semibold text-terracotta-700">{phoneError}</Text>
          ) : (
            <Text className="text-xs text-ink-subtle">
              Con código de país. Es privado: solo lo ves vos, salvo que elijas mostrarlo en tu catálogo de venta.
            </Text>
          )}
        </View>

        <View className="flex-row items-start justify-between gap-4 rounded-2xl border border-border/80 bg-canvas/50 p-3.5">
          <View className="min-w-0 flex-1 gap-0.5">
            <FieldLabel icon={Store}>Mostrar teléfono en mi catálogo de venta</FieldLabel>
            <Text className="text-xs text-ink-subtle">
              {canShowOnSale
                ? 'Cualquiera que tenga tu link de venta va a ver tu número y podrá escribirte por WhatsApp.'
                : 'Cargá un teléfono válido para poder activarlo.'}
            </Text>
          </View>
          <Press
            accessibilityRole="switch"
            accessibilityLabel="Mostrar teléfono en mi catálogo de venta"
            accessibilityState={{ checked: effectiveShowOnSale, disabled: !canShowOnSale }}
            disabled={!canShowOnSale}
            onPress={() => setShowOnSale(!effectiveShowOnSale)}
            hitSlop={10}
            className={cx('shrink-0', !canShowOnSale && 'opacity-50')}
          >
            <View
              className={cx(
                'h-6 w-11 flex-row items-center rounded-full p-0.5',
                effectiveShowOnSale ? 'justify-end bg-forest-600' : 'justify-start border border-border-strong bg-canvas-deep',
              )}
            >
              <View className="h-5 w-5 rounded-full bg-white shadow-xs" />
            </View>
          </Press>
        </View>
      </View>

      {saveError ? (
        <Text accessibilityRole="alert" className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs font-semibold text-terracotta-700">
          {saveError}
        </Text>
      ) : null}

      <View className="flex-row flex-wrap items-center justify-end gap-3 border-t border-border/70 pt-4">
        <View className="mr-auto" accessibilityLiveRegion="polite">
          {savedAt && !isDirty ? (
            <View className="flex-row items-center gap-1">
              <Icon icon={CheckCircle2} className="h-3.5 w-3.5 text-forest-600" />
              <Text className="text-xs font-semibold text-forest-600">Perfil actualizado</Text>
            </View>
          ) : null}
        </View>
        <Press
          onPress={() => void onSave()}
          disabled={saving || !isDirty}
          accessibilityState={{ disabled: saving || !isDirty, busy: saving }}
          className={cx(
            'min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-5 shadow-xs',
            (saving || !isDirty) && 'opacity-55',
          )}
        >
          {saving ? <Spinner className="h-4 w-4 text-white" /> : null}
          <Text className="text-sm font-bold text-white">{saving ? 'Guardando…' : 'Guardar cambios'}</Text>
        </Press>
      </View>
    </Card>
  );
}

/** Descripción corta de un cambio guardado en el celu. */
function describeOp(item: OutboxItem, gameName: (gameId: string) => string): string {
  const { op } = item;
  switch (op.kind) {
    case 'playLog.create':
      return `Partida de ${op.preview.gameName}`;
    case 'library.update':
      return op.status
        ? `${gameName(op.gameId)}: pasar a "${STATUS_LABEL[op.status] ?? op.status}"`
        : `${gameName(op.gameId)}: cambios de la copia`;
    case 'library.remove':
      return `${gameName(op.gameId)}: quitar de la ludoteca`;
    case 'playLog.update':
      return `Editar partida de ${op.preview.gameName}`;
    case 'playLog.remove':
      return `Borrar partida de ${op.preview.gameName}`;
    case 'session.rsvp':
      return `${op.preview.sessionTitle}: ${op.rsvp === 'going' ? 'voy' : op.rsvp === 'maybe' ? 'tal vez' : 'no voy'}`;
    case 'session.vote':
      return `${op.preview.sessionTitle}: ${op.remove ? 'sacar voto a' : 'votar'} ${op.preview.gameName}`;
    case 'wishlist.update':
      return `Wishlist: editar ${op.preview.gameName}`;
    case 'wishlist.remove':
      return `Wishlist: quitar ${op.preview.gameName}`;
  }
}

function OutboxSection() {
  const { items, syncing } = useOutbox();
  const { library } = useAppState();
  if (items.length === 0) return null;

  const gameName = (gameId: string) => {
    const game = library.find((g) => g.id === gameId);
    return game ? game.nameEs?.trim() || game.name : 'Un juego';
  };
  const discard = (item: OutboxItem) =>
    Alert.alert('Descartar cambio', `${describeOp(item, gameName)}. ¿Lo descartás? No se va a enviar.`, [
      { text: 'Volver', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => void discardOutboxItem(item.id) },
    ]);

  return (
    <Card className="gap-3 border-ochre-200">
      <SectionTitle icon={CloudOff}>Cambios sin enviar</SectionTitle>
      <Text className="text-sm text-ink-muted">
        Se mandan solos cuando hay conexión. Los que fallaron necesitan que decidas qué hacer.
      </Text>
      {items.map((item) => (
        <View key={item.id} className="gap-1 border-t border-border/70 pt-3">
          <Text className="text-sm font-semibold text-ink">{describeOp(item, gameName)}</Text>
          {item.status === 'failed' ? (
            <>
              <Text className="text-xs font-semibold text-terracotta-700">{item.lastError ?? 'No se pudo enviar.'}</Text>
              <View className="flex-row gap-5 pt-1">
                <Press
                  accessibilityLabel={`Reintentar: ${describeOp(item, gameName)}`}
                  hitSlop={8}
                  onPress={() => void retryOutboxItem(item.id)}
                >
                  <Text className="text-sm font-bold text-forest-700">Reintentar</Text>
                </Press>
                <Press accessibilityLabel={`Descartar: ${describeOp(item, gameName)}`} hitSlop={8} onPress={() => discard(item)}>
                  <Text className="text-sm font-bold text-terracotta-700">Descartar</Text>
                </Press>
              </View>
            </>
          ) : (
            <Text className="text-xs text-ink-subtle">
              {item.lastError ? `Esperando conexión (último intento: ${item.lastError})` : 'Esperando conexión'}
            </Text>
          )}
        </View>
      ))}
      <Press
        disabled={syncing}
        accessibilityState={{ disabled: syncing, busy: syncing }}
        onPress={() => void flushOutbox()}
        className={cx('min-h-11 flex-row items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4', syncing && 'opacity-60')}
      >
        {syncing ? <Spinner className="h-4 w-4 text-forest-700" /> : null}
        <Text className="text-sm font-bold text-forest-700">{syncing ? 'Enviando…' : 'Enviar ahora'}</Text>
      </Press>
    </Card>
  );
}

function PushSection() {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onActivate = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('Activando…');
    try {
      const result = await registerForPush();
      setStatus(
        result.status === 'registered'
          ? 'Avisos activados en este dispositivo.'
          : result.status === 'denied'
            ? 'No diste permiso para notificaciones. Podés activarlo en los ajustes del teléfono.'
            : result.reason,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudieron activar los avisos.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="gap-3">
      <SectionTitle icon={Bell}>Avisos</SectionTitle>
      <Text className="text-sm text-ink-muted">
        Te avisamos cuando se arma una juntada en tus grupos, cuando se elige el juego o se cancela, y cuando alguien
        registra una partida en la que jugaste.
      </Text>
      <Press
        disabled={busy}
        accessibilityState={{ disabled: busy, busy }}
        onPress={() => void onActivate()}
        className={cx('min-h-11 flex-row items-center justify-center gap-2 rounded-xl border border-forest-200 bg-forest-50 px-4', busy && 'opacity-60')}
      >
        {busy ? <Spinner className="h-4 w-4 text-forest-700" /> : <Icon icon={Bell} className="h-4 w-4 text-forest-700" />}
        <Text className="text-sm font-bold text-forest-700">Activar avisos en este dispositivo</Text>
      </Press>
      {status ? (
        <Text accessibilityLiveRegion="polite" className="text-xs text-ink-muted">
          {status}
        </Text>
      ) : null}
    </Card>
  );
}

export function ProfileScreen() {
  const { backendUser, signOut } = useAuth();
  const { currentUser } = useAppState();
  const { items: outbox } = useOutbox();
  const [signingOut, setSigningOut] = useState(false);

  const doSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const confirmSignOut = () =>
    Alert.alert(
      outbox.length > 0 ? 'Hay cambios sin enviar' : 'Cerrar sesión',
      outbox.length > 0
        ? `Tenés ${outbox.length} ${outbox.length === 1 ? 'cambio guardado' : 'cambios guardados'} en el celu que no llegaron al servidor. Si cerrás sesión, se pierden.`
        : '¿Querés cerrar sesión en este celular?',
      [
        { text: 'Volver', style: 'cancel' },
        { text: outbox.length > 0 ? 'Cerrar igual' : 'Cerrar sesión', style: 'destructive', onPress: () => void doSignOut() },
      ],
    );

  const memberSince = backendUser ? formatMemberSince(backendUser.createdAt) : null;

  return (
    <Page>
      <View className="gap-1">
        <Text className="font-display text-3xl font-semibold tracking-tight text-ink">Mi perfil</Text>
        <Text className="text-sm text-ink-muted">Tus datos de cuenta y cómo te ven los demás.</Text>
      </View>

      <Card className="flex-row items-center gap-4">
        <UserAvatar user={currentUser} className="h-16 w-16" textClassName="text-xl" />
        <View className="min-w-0 flex-1 gap-1">
          <Text numberOfLines={1} className="font-display text-xl font-semibold text-ink">
            {backendUser?.displayName ?? currentUser.displayName}
          </Text>
          {backendUser?.email ? (
            <View className="min-w-0 flex-row items-center gap-1.5">
              <Icon icon={Mail} className="h-3.5 w-3.5 text-ink-muted" />
              <Text numberOfLines={1} className="flex-1 text-sm text-ink-muted">{backendUser.email}</Text>
            </View>
          ) : null}
          {memberSince ? <Text className="text-xs font-medium text-ink-subtle">Miembro desde {memberSince}</Text> : null}
        </View>
      </Card>

      <OutboxSection />

      {backendUser ? (
        <ProfileForm key={backendUser.id} user={backendUser} />
      ) : (
        <Card>
          <Text className="text-sm text-ink-muted">
            No se pudo cargar tu perfil. Si no tenés conexión, vas a poder editarlo cuando vuelva.
          </Text>
        </Card>
      )}

      <PushSection />

      <Card className="gap-3">
        <SectionTitle icon={Palette}>Apariencia</SectionTitle>
        <ThemeToggle variant="full" />
      </Card>

      <Press
        disabled={signingOut}
        accessibilityState={{ disabled: signingOut, busy: signingOut }}
        onPress={confirmSignOut}
        className={cx(
          'min-h-11 flex-row items-center justify-center gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-4',
          signingOut && 'opacity-60',
        )}
      >
        <Icon icon={LogOut} className="h-4 w-4 text-terracotta-700" />
        <Text className="text-sm font-bold text-terracotta-700">{signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</Text>
      </Press>

      <View className="flex-row items-center justify-center gap-1.5">
        <Icon icon={Server} className="h-3 w-3 text-ink-subtle" />
        <Text className={cx('text-[11px]', API_URL ? 'text-ink-subtle' : 'text-terracotta-700')}>
          {API_URL ? `Servidor: ${API_URL}` : 'Esta versión no tiene configurada la dirección del servidor.'}
        </Text>
      </View>
    </Page>
  );
}
