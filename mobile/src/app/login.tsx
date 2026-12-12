import { AlertCircle, CheckCircle2, Dices, Eye, EyeOff, KeyRound, Mail, User as UserIcon, Users } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type TextInputInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BggBadge } from '@/components/ui/BggBadge';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { describeAuthError, useAuth } from '@/context/auth';
import { API_URL } from '@/lib/config';
import { isGoogleSignInAvailable } from '@/lib/google-signin';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

type Mode = 'signin' | 'signup' | 'reset';

const HEADING: Record<Mode, string> = {
  signin: 'Iniciá sesión',
  signup: 'Creá tu cuenta',
  reset: 'Recuperar contraseña',
};

const SUBTITLE: Record<Mode, string> = {
  signin: 'Guardá tu ludoteca, sincronizá BGG y votá en las juntadas de tu grupo.',
  signup: 'Sumá tus juegos de mesa y armá la próxima juntada en minutos.',
  reset: 'Ingresá tu email y te enviaremos un enlace seguro para restablecerla.',
};

const fieldClass = 'min-h-11 w-full rounded-xl border border-border-strong bg-surface pl-10 pr-3.5 text-sm text-ink';

function GoogleGlyph() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
      <Path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
      <Path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
      <Path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
    </Svg>
  );
}

function FieldIcon({ icon }: { icon: typeof Mail }) {
  return (
    <View pointerEvents="none" className="absolute bottom-0 left-3.5 top-0 justify-center">
      <Icon icon={icon} className="h-4 w-4 text-ink-subtle" />
    </View>
  );
}

/** Pantalla de bienvenida de la web: panel verde con la marca y el formulario de acceso (AuthForm). */
export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { signIn, signUp, signInWithGoogle, resetPassword } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const isBusy = submitting || googleSubmitting;
  const showGoogle = isGoogleSignInAvailable();

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrorMessage(null);
    setInfoMessage(null);
    setShowPassword(false);
  };

  const onGoogle = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      setErrorMessage(describeAuthError(error));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const onSubmit = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setInfoMessage(null);
    if (!email.trim()) {
      setErrorMessage('Ingresá tu email.');
      return;
    }
    if (mode !== 'reset' && !password) {
      setErrorMessage('Ingresá tu contraseña.');
      return;
    }
    if (mode === 'signup' && displayName.trim().length < 2) {
      setErrorMessage('Ingresá tu nombre (al menos 2 caracteres).');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else if (mode === 'signup') {
        await signUp({ email, password, displayName });
      } else {
        await resetPassword(email);
        setInfoMessage('Te enviamos un correo para restablecer tu contraseña. Revisá tu bandeja de entrada o spam.');
      }
    } catch (error) {
      setErrorMessage(describeAuthError(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-canvas" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1" contentContainerClassName="grow" keyboardShouldPersistTaps="handled">
        {/* Panel de marca: siempre oscuro, como en la web. */}
        <View className="gap-6 bg-[#1E4D3B] px-6 pb-8 dark:bg-[#17352A]" style={{ paddingTop: insets.top + 20 }}>
          <View className="flex-row flex-wrap items-center justify-between gap-3">
            <View className="flex-row items-center gap-3">
              <Icon icon={Dices} className="h-8 w-8 text-[#E9C98D]" />
              <View>
                <Text className="font-display text-xl font-semibold leading-tight tracking-tight text-white">¿A qué jugamos?</Text>
                <Text className="text-xs font-medium text-white/70">Ludoteca colaborativa</Text>
              </View>
            </View>
            <BggBadge height={20} className="border-white/15 bg-transparent px-3 py-1.5" />
          </View>
          <View className="gap-3">
            <View className="flex-row items-center gap-2">
              <Icon icon={Users} className="h-3.5 w-3.5 text-[#E9C98D]" />
              <Text className="text-sm font-semibold text-[#E9C98D]">Tu grupo, tus juegos, una sola mesa</Text>
            </View>
            <Text className="font-display text-3xl font-semibold leading-tight tracking-tight text-white">
              La ludoteca compartida para decidir juntos qué sale a la mesa.
            </Text>
          </View>
        </View>

        {/* Panel de acceso */}
        <View className="flex-1 gap-5 border-t border-border bg-sidebar px-6 pt-6" style={{ paddingBottom: Math.max(32, insets.bottom + 16) }}>
          <View className="flex-row justify-end">
            <ThemeToggle variant="compact" />
          </View>

          <View className="gap-1">
            {mode === 'signin' ? <Text className="text-xs font-bold text-forest-600">Bienvenido a la mesa</Text> : null}
            <Text className="font-display text-2xl font-semibold tracking-tight text-ink">{HEADING[mode]}</Text>
            <Text className="text-xs leading-snug text-ink-muted">{SUBTITLE[mode]}</Text>
          </View>

          <View className="gap-4">
            {mode !== 'reset' ? (
              <View accessibilityRole="tablist" className="flex-row rounded-xl border border-border/80 bg-canvas-subtle p-1">
                {(['signin', 'signup'] as const).map((m) => (
                  <Press
                    key={m}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: mode === m }}
                    onPress={() => switchMode(m)}
                    className={cx('min-h-9 flex-1 items-center justify-center rounded-lg py-2', mode === m && 'bg-surface shadow-xs')}
                  >
                    <Text className={cx('text-xs font-bold', mode === m ? 'text-forest-700' : 'text-ink-muted')}>
                      {m === 'signin' ? 'Iniciar sesión' : 'Crear cuenta'}
                    </Text>
                  </Press>
                ))}
              </View>
            ) : null}

            {mode !== 'reset' && showGoogle ? (
              <>
                <Press
                  disabled={isBusy}
                  accessibilityState={{ disabled: isBusy, busy: googleSubmitting }}
                  onPress={() => void onGoogle()}
                  className={cx(
                    'min-h-11 w-full flex-row items-center justify-center gap-2.5 rounded-xl border border-border-strong bg-surface px-4 shadow-xs',
                    isBusy && 'opacity-60',
                  )}
                >
                  {googleSubmitting ? <Spinner className="h-4 w-4 text-ink-muted" /> : <GoogleGlyph />}
                  <Text className="text-sm font-semibold text-ink">Continuar con Google</Text>
                </Press>
                <View className="flex-row items-center py-0.5">
                  <View className="flex-1 border-t border-border" />
                  <Text className="px-3 text-xs font-semibold text-ink-subtle">o con tu email</Text>
                  <View className="flex-1 border-t border-border" />
                </View>
              </>
            ) : null}

            {errorMessage ? (
              <View accessibilityRole="alert" className="flex-row items-start gap-2.5 rounded-xl border border-terracotta-200 bg-terracotta-50 px-3.5 py-3">
                <Icon icon={AlertCircle} className="mt-0.5 h-4 w-4 text-terracotta-700" />
                <Text className="flex-1 text-xs font-medium text-terracotta-700">{errorMessage}</Text>
              </View>
            ) : null}
            {infoMessage ? (
              <View accessibilityLiveRegion="polite" className="flex-row items-start gap-2.5 rounded-xl border border-forest-200 bg-forest-50 px-3.5 py-3">
                <Icon icon={CheckCircle2} className="mt-0.5 h-4 w-4 text-forest-700" />
                <Text className="flex-1 text-xs font-medium text-forest-700">{infoMessage}</Text>
              </View>
            ) : null}

            <View className="gap-3.5">
              {mode === 'signup' ? (
                <View className="gap-1.5">
                  <Text className="text-xs font-bold text-ink">Nombre en la mesa</Text>
                  <View>
                    <FieldIcon icon={UserIcon} />
                    <Input
                      value={displayName}
                      onChangeText={setDisplayName}
                      placeholder="Ej. Agustín"
                      autoComplete="name"
                      textContentType="name"
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => emailRef.current?.focus()}
                      accessibilityLabel="Nombre en la mesa"
                      className={fieldClass}
                    />
                  </View>
                </View>
              ) : null}

              <View className="gap-1.5">
                <Text className="text-xs font-bold text-ink">Email</Text>
                <View>
                  <FieldIcon icon={Mail} />
                  <Input
                    ref={emailRef}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="tu@email.com"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="username"
                    returnKeyType={mode === 'reset' ? 'done' : 'next'}
                    submitBehavior={mode === 'reset' ? 'blurAndSubmit' : 'submit'}
                    onSubmitEditing={() => (mode === 'reset' ? void onSubmit() : passwordRef.current?.focus())}
                    accessibilityLabel="Email"
                    className={fieldClass}
                  />
                </View>
              </View>

              {mode !== 'reset' ? (
                <View className="gap-1.5">
                  <View className="flex-row flex-wrap items-center justify-between gap-2">
                    <Text className="text-xs font-bold text-ink">Contraseña</Text>
                    {mode === 'signin' ? (
                      <Press onPress={() => switchMode('reset')} hitSlop={8}>
                        <Text className="text-xs font-semibold text-forest-600">¿Olvidaste tu contraseña?</Text>
                      </Press>
                    ) : null}
                  </View>
                  <View>
                    <FieldIcon icon={KeyRound} />
                    <Input
                      ref={passwordRef}
                      value={password}
                      onChangeText={setPassword}
                      placeholder={mode === 'signup' ? 'Mínimo 6 caracteres' : 'Tu contraseña'}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      textContentType={mode === 'signup' ? 'newPassword' : 'password'}
                      returnKeyType="done"
                      onSubmitEditing={() => void onSubmit()}
                      accessibilityLabel="Contraseña"
                      className={cx(fieldClass, 'pr-11')}
                    />
                    <Press
                      onPress={() => setShowPassword((p) => !p)}
                      accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      accessibilityState={{ selected: showPassword }}
                      className="absolute bottom-0 right-1.5 top-0 w-9 items-center justify-center"
                    >
                      <Icon icon={showPassword ? EyeOff : Eye} className="h-4 w-4 text-ink-subtle" />
                    </Press>
                  </View>
                </View>
              ) : null}

              <Press
                disabled={isBusy}
                accessibilityState={{ disabled: isBusy, busy: submitting }}
                onPress={() => void onSubmit()}
                className={cx(
                  'min-h-11 w-full flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-4 shadow-xs',
                  isBusy && 'opacity-60',
                )}
              >
                {submitting ? <Spinner className="h-4 w-4 text-white" /> : null}
                <Text className="text-sm font-bold text-white">
                  {mode === 'signin' ? 'Iniciar sesión' : mode === 'signup' ? 'Crear cuenta' : 'Enviar enlace de recuperación'}
                </Text>
              </Press>

              {mode === 'reset' ? (
                <Press onPress={() => switchMode('signin')} className="min-h-9 w-full items-center justify-center">
                  <Text className="text-xs font-semibold text-ink-muted">Volver a iniciar sesión</Text>
                </Press>
              ) : null}
            </View>
          </View>

          <Text className={cx('mt-auto text-center text-[11px]', API_URL ? 'text-ink-subtle' : 'text-terracotta-700')}>
            {API_URL ? `Servidor: ${API_URL}` : 'Esta versión no tiene configurada la dirección del servidor.'}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
