import { CheckCircle2, Loader2, Mail, Phone, Store, UserRound } from 'lucide-react';
import { startTransition, useActionState, useState } from 'react';
import { flushSync } from 'react-dom';
import { ApiError } from '../api/client';
import { GuestLockedView } from '../components/auth/GuestLockedView';
import { UserAvatar } from '../components/ui/UserAvatar';
import { useAppState } from '../context/AppStateContext';
import { useAuth, type BackendUserProfile } from '../context/AuthContext';

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 80;
// Mismo formato que valida el backend (E.164): + código de país y 8 a 15 dígitos.
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

/** Quita espacios, guiones, puntos y paréntesis: "+54 9 11 1234-5678" → "+5491112345678". */
function normalizePhone(value: string): string {
  return value.replace(/[\s\-().]/g, '');
}

function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < NAME_MIN_LENGTH) {
    return `El nombre debe tener al menos ${NAME_MIN_LENGTH} caracteres.`;
  }
  if (trimmed.length > NAME_MAX_LENGTH) {
    return `El nombre puede tener hasta ${NAME_MAX_LENGTH} caracteres.`;
  }
  return null;
}

function validatePhone(value: string): string | null {
  const normalized = normalizePhone(value);
  if (!normalized) return null;
  if (!normalized.startsWith('+')) {
    return 'Agregá el código de país, por ejemplo +54 9 11 1234 5678.';
  }
  if (!E164_PATTERN.test(normalized)) {
    return 'Revisá el número: solo dígitos, con código de país (8 a 15 dígitos).';
  }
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

interface SaveState {
  /** Error del último guardado y los valores con los que se intentó (se oculta al editar). */
  error: { message: string; attempt: string } | null;
  savedAt: number | null;
}

const INITIAL_SAVE_STATE: SaveState = { error: null, savedAt: null };

const inputClass =
  'w-full min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-base sm:text-sm font-semibold text-ink placeholder:font-medium placeholder:text-ink-subtle focus:border-forest-600 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-forest-600/15 aria-[invalid=true]:border-terracotta-500';

function ProfileForm({ user }: { user: BackendUserProfile }) {
  const { updateAccountProfile } = useAuth();
  const { currentUser } = useAppState();

  const [name, setName] = useState(user.displayName);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [showOnSale, setShowOnSale] = useState(Boolean(user.showPhoneOnSale));
  const [showErrors, setShowErrors] = useState(false);

  const nameError = validateName(name);
  const phoneError = validatePhone(phone);
  const normalizedName = name.trim();
  const normalizedPhone = normalizePhone(phone) || null;
  const nameChanged = normalizedName !== user.displayName;
  const phoneChanged = normalizedPhone !== (user.phone ?? null);
  // Sin un teléfono válido la opción no aplica (el servidor también la apaga).
  const canShowOnSale = Boolean(normalizedPhone) && !phoneError;
  const effectiveShowOnSale = canShowOnSale && showOnSale;
  const showOnSaleChanged = effectiveShowOnSale !== Boolean(user.showPhoneOnSale);
  const isDirty = nameChanged || phoneChanged || showOnSaleChanged;
  const memberSince = formatMemberSince(user.createdAt);
  // Firma de los valores actuales: el error de guardado solo se muestra mientras no cambien.
  const currentAttempt = `${normalizedName}|${normalizedPhone ?? ''}|${effectiveShowOnSale}`;

  const [saveState, saveAction, isSaving] = useActionState<SaveState, FormData>(
    async (previous) => {
      if (!isDirty) return previous;
      if (nameError || phoneError) {
        // flushSync: el error tiene que estar renderizado (aria-invalid + descripción)
        // antes de mover el foco, si no el lector de pantalla anuncia el campo sin error.
        flushSync(() => setShowErrors(true));
        // Llevamos el foco al primer campo inválido para que el error se anuncie y se vea.
        document.getElementById(nameError ? 'profile-name' : 'profile-phone')?.focus();
        return previous;
      }

      try {
        const updated = await updateAccountProfile({
          ...(nameChanged ? { displayName: normalizedName } : {}),
          ...(phoneChanged ? { phone: normalizedPhone } : {}),
          ...(showOnSaleChanged ? { showPhoneOnSale: effectiveShowOnSale } : {}),
        });
        if (!updated) {
          return {
            error: {
              message: 'Tu sesión expiró. Volvé a iniciar sesión para guardar los cambios.',
              attempt: currentAttempt,
            },
            savedAt: null,
          };
        }
        // Después de un await hay que volver a marcar las actualizaciones como Transition.
        startTransition(() => {
          // Usamos lo que guardó el servidor (puede haber normalizado de más).
          setName(updated.displayName);
          setPhone(updated.phone ?? '');
          setShowOnSale(Boolean(updated.showPhoneOnSale));
          setShowErrors(false);
        });
        return { error: null, savedAt: Date.now() };
      } catch (error) {
        // Devolvemos el error como estado: si lo lanzáramos iría al Error Boundary.
        return {
          error: { message: describeSaveError(error), attempt: currentAttempt },
          savedAt: null,
        };
      }
    },
    INITIAL_SAVE_STATE,
  );

  // Se oculta al reintentar (isSaving) o al editar los valores que fallaron.
  const saveError =
    !isSaving && saveState.error?.attempt === currentAttempt ? saveState.error.message : null;

  const nameInvalid = showErrors && Boolean(nameError);
  const phoneInvalid = showErrors && Boolean(phoneError);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">Mi perfil</h1>
        <p className="text-sm text-ink-muted">
          Tus datos de cuenta y cómo te ven los demás.
        </p>
      </header>

      <section
        aria-label="Resumen de la cuenta"
        className="flex items-center gap-4 rounded-3xl border border-border bg-surface p-5 shadow-[var(--shadow-card)]"
      >
        <span aria-hidden="true" className="shrink-0">
          <UserAvatar user={currentUser} className="h-16 w-16 text-xl" />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="font-display text-xl font-semibold text-ink truncate">
            {user.displayName}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-ink-muted min-w-0">
            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{user.email}</span>
          </p>
          {memberSince && (
            <p className="text-xs font-medium text-ink-subtle">Miembro desde {memberSince}</p>
          )}
        </div>
      </section>

      <form
        action={saveAction}
        noValidate
        className="space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
      >
        {/* Bloqueado mientras se guarda: lo tipeado en ese lapso lo pisaría la respuesta. */}
        <fieldset disabled={isSaving} className="space-y-5 disabled:opacity-70">
          <legend className="sr-only">Datos del perfil</legend>
          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <UserRound className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
              Nombre visible
            </label>
            <input
              id="profile-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
              maxLength={NAME_MAX_LENGTH}
              autoComplete="name"
              required
              aria-invalid={nameInvalid}
              aria-describedby={nameInvalid ? 'profile-name-error' : 'profile-name-hint'}
              className={inputClass}
            />
            {nameInvalid ? (
              <p id="profile-name-error" className="text-xs font-semibold text-terracotta-700">
                {nameError}
              </p>
            ) : (
              <p id="profile-name-hint" className="text-xs text-ink-subtle">
                Así te ven en tus grupos, juntadas y links públicos de venta y wishlist.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-phone" className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Phone className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
              Teléfono <span className="font-medium text-ink-subtle">(opcional)</span>
            </label>
            <input
              id="profile-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
              }}
              maxLength={40}
              placeholder="+54 9 11 1234 5678"
              aria-invalid={phoneInvalid}
              aria-describedby={phoneInvalid ? 'profile-phone-error' : 'profile-phone-hint'}
              className={`${inputClass} num-tabular`}
            />
            {phoneInvalid ? (
              <p id="profile-phone-error" className="text-xs font-semibold text-terracotta-700">
                {phoneError}
              </p>
            ) : (
              <p id="profile-phone-hint" className="text-xs text-ink-subtle">
                Con código de país. Es privado: solo lo ves vos, salvo que elijas mostrarlo en tu
                catálogo de venta.
              </p>
            )}
          </div>

          <div className="flex items-start justify-between gap-4 rounded-2xl border border-border/80 bg-canvas/50 p-3.5">
            <div className="min-w-0 space-y-0.5">
              <label
                htmlFor="profile-show-phone"
                className="flex items-center gap-1.5 text-xs font-bold text-ink"
              >
                <Store className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                Mostrar teléfono en mi catálogo de venta
              </label>
              <p id="profile-show-phone-hint" className="text-xs text-ink-subtle">
                {canShowOnSale
                  ? 'Cualquiera que tenga tu link de venta va a ver tu número y podrá escribirte por WhatsApp.'
                  : 'Cargá un teléfono válido para poder activarlo.'}
              </p>
            </div>
            <button
              id="profile-show-phone"
              type="button"
              role="switch"
              aria-checked={effectiveShowOnSale}
              aria-describedby="profile-show-phone-hint"
              disabled={!canShowOnSale}
              onClick={() => setShowOnSale(!effectiveShowOnSale)}
              className="-m-2.5 inline-flex shrink-0 items-center justify-center rounded-full p-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span
                className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${
                  effectiveShowOnSale ? 'bg-forest-600' : 'bg-canvas-deep ring-1 ring-inset ring-border-strong'
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    effectiveShowOnSale ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>
        </fieldset>

        {saveError && (
          <p
            role="alert"
            className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs font-semibold text-terracotta-700"
          >
            {saveError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/70 pt-4">
          <p role="status" className="mr-auto text-xs font-semibold text-forest-600">
            {saveState.savedAt && !isDirty ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Perfil actualizado
              </span>
            ) : null}
          </p>
          <button
            type="submit"
            disabled={isSaving || !isDirty}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-forest-600 px-5 text-sm font-bold text-white shadow-xs hover:bg-forest-700 disabled:opacity-55 disabled:cursor-not-allowed transition"
          >
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {isSaving ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ProfilePage() {
  const { isAuthenticated, loading, backendUser } = useAuth();

  if (!loading && !isAuthenticated) {
    return (
      <GuestLockedView
        eyebrow="Tu cuenta"
        pageTitle="Mi perfil"
        pageSubtitle="Tu nombre visible y tus datos de contacto."
        icon={UserRound}
        lockTitle="El perfil requiere una cuenta"
        lockDescription="En modo invitado no tenés un perfil propio. Iniciá sesión para elegir cómo te ven los demás."
        benefits={[
          'Elegí el nombre con el que te ven en tus grupos y juntadas.',
          'Sumá un teléfono de contacto para tu catálogo de venta.',
        ]}
      />
    );
  }

  // AppShell ya muestra el esqueleto / reintento mientras se sincroniza la cuenta.
  if (!backendUser) return null;

  return <ProfileForm key={backendUser.id} user={backendUser} />;
}
