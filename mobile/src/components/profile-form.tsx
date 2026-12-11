import type { AuthUserResponse } from '@aquejugamos/shared/api-types';
import { ApiError } from '@aquejugamos/shared/http';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useAuth } from '@/context/auth';
import { usePalette } from '@/lib/theme';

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

function describeSaveError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)) {
      const first = error.details[0] as { message?: unknown } | undefined;
      if (typeof first?.message === 'string') return first.message;
    }
    return error.message;
  }
  return 'No se pudo guardar tu perfil. Probá de nuevo.';
}

/** Edición del perfil propio: nombre, teléfono y si se muestra en el catálogo de venta (igual que la web). */
export function ProfileForm({ user }: { user: AuthUserResponse }) {
  const c = usePalette();
  const { updateProfile } = useAuth();
  const [name, setName] = useState(user.displayName);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [showOnSale, setShowOnSale] = useState(Boolean(user.showPhoneOnSale));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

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

  const edit = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setSaved(false);
    setSaveError(null);
  };

  const save = async () => {
    if (savingRef.current || !isDirty) return;
    if (nameError || phoneError) {
      setShowErrors(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      await updateProfile({
        ...(nameChanged ? { displayName: normalizedName } : {}),
        ...(phoneChanged ? { phone: normalizedPhone } : {}),
        ...(showOnSaleChanged ? { showPhoneOnSale: effectiveShowOnSale } : {}),
      });
      setShowErrors(false);
      setSaved(true);
    } catch (e) {
      setSaveError(describeSaveError(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const inputStyle = [styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }];
  const nameInvalid = showErrors && Boolean(nameError);
  const phoneInvalid = showErrors && Boolean(phoneError);

  return (
    <View style={styles.form}>
      <View style={styles.field}>
        <Text style={[styles.label, { color: c.text }]}>Nombre</Text>
        <TextInput
          accessibilityLabel="Nombre"
          value={name}
          onChangeText={edit(setName)}
          maxLength={NAME_MAX_LENGTH + 20}
          autoComplete="name"
          style={[inputStyle, nameInvalid && { borderColor: c.danger }]}
        />
        {nameInvalid ? <Text style={{ color: c.danger, fontSize: 13 }}>{nameError}</Text> : null}
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: c.text }]}>Teléfono</Text>
        <TextInput
          accessibilityLabel="Teléfono"
          accessibilityHint="Con código de país, por ejemplo +54 9 11 1234 5678"
          placeholder="+54 9 11 1234 5678"
          placeholderTextColor={c.muted}
          value={phone}
          onChangeText={edit(setPhone)}
          maxLength={40}
          keyboardType="phone-pad"
          autoComplete="tel"
          style={[inputStyle, phoneInvalid && { borderColor: c.danger }]}
        />
        <Text style={{ color: phoneInvalid ? c.danger : c.muted, fontSize: 13 }}>
          {phoneInvalid
            ? phoneError
            : 'Con código de país. Es privado: solo lo ves vos, salvo que elijas mostrarlo en tu catálogo de venta.'}
        </Text>
      </View>

      <View style={styles.switchRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.label, { color: c.text }]}>Mostrar teléfono en mi catálogo de venta</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>
            {canShowOnSale
              ? 'Cualquiera que tenga tu link de venta va a ver tu número y podrá escribirte por WhatsApp.'
              : 'Cargá un teléfono válido para poder activarlo.'}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Mostrar teléfono en mi catálogo de venta"
          value={effectiveShowOnSale}
          disabled={!canShowOnSale}
          onValueChange={edit(setShowOnSale)}
          trackColor={{ true: c.brand, false: c.border }}
        />
      </View>

      {saveError ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: c.danger }}>
          {saveError}
        </Text>
      ) : null}
      {saved && !isDirty ? (
        <Text accessibilityLiveRegion="polite" style={{ color: c.brand, fontWeight: '600' }}>
          Perfil guardado.
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !isDirty || saving, busy: saving }}
        disabled={!isDirty || saving}
        onPress={() => void save()}
        style={[styles.button, { backgroundColor: c.brand, opacity: !isDirty || saving ? 0.5 : 1 }]}
      >
        {saving ? (
          <ActivityIndicator color={c.brandText} />
        ) : (
          <Text style={{ color: c.brandText, fontWeight: '700' }}>Guardar cambios</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14, marginTop: 8 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
});
