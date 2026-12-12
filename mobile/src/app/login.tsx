import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { describeAuthError, useAuth } from '@/context/auth';
import { API_URL } from '@/lib/config';
import { isGoogleSignInAvailable } from '@/lib/google-signin';
import { usePalette } from '@/lib/theme';

export default function LoginScreen() {
  const { signIn, signInWithGoogle, resetPassword } = useAuth();
  const c = usePalette();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const onSubmit = async () => {
    if (busy) return;
    if (!email.trim() || !password) {
      setMessage({ text: 'Completá email y contraseña.', error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await signIn(email, password);
    } catch (error) {
      setMessage({ text: describeAuthError(error), error: true });
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await signInWithGoogle();
    } catch (error) {
      setMessage({ text: describeAuthError(error), error: true });
    } finally {
      setBusy(false);
    }
  };

  const onReset = async () => {
    if (busy) return;
    if (!email.trim()) {
      setMessage({ text: 'Escribí tu email para recuperar la contraseña.', error: true });
      return;
    }
    setBusy(true);
    try {
      await resetPassword(email);
      setMessage({ text: 'Te mandamos un email para elegir una contraseña nueva.', error: false });
    } catch (error) {
      setMessage({ text: describeAuthError(error), error: true });
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }];

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.container}>
          <Text style={[styles.title, { color: c.brand }]}>¿A qué jugamos?</Text>
          <Text style={[styles.subtitle, { color: c.muted }]}>
            Entrá con la misma cuenta que usás en la web.
          </Text>

          {isGoogleSignInAvailable() ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy, busy }}
                disabled={busy}
                onPress={onGoogle}
                style={[styles.button, styles.google, { borderColor: c.border, backgroundColor: c.surface, opacity: busy ? 0.7 : 1 }]}
              >
                <Text style={[styles.buttonText, { color: c.text }]}>Entrar con Google</Text>
              </Pressable>
              <Text style={[styles.or, { color: c.muted }]}>o con email</Text>
            </>
          ) : null}

          <TextInput
            style={inputStyle}
            accessibilityLabel="Email"
            placeholder="Email"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            submitBehavior="submit"
            placeholderTextColor={c.muted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            ref={passwordRef}
            style={inputStyle}
            accessibilityLabel="Contraseña"
            placeholder="Contraseña"
            returnKeyType="go"
            placeholderTextColor={c.muted}
            secureTextEntry
            autoComplete="password"
            textContentType="password"
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={onSubmit}
          />

          {message ? (
            <Text
              accessibilityRole={message.error ? 'alert' : undefined}
              accessibilityLiveRegion="polite"
              style={{ color: message.error ? c.danger : c.brand }}
            >
              {message.text}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy }}
            disabled={busy}
            onPress={onSubmit}
            style={[styles.button, { backgroundColor: c.brand, opacity: busy ? 0.7 : 1 }]}
          >
            {busy ? (
              <ActivityIndicator color={c.brandText} />
            ) : (
              <Text style={[styles.buttonText, { color: c.brandText }]}>Entrar</Text>
            )}
          </Pressable>

          <Pressable accessibilityRole="button" disabled={busy} onPress={onReset} style={styles.link}>
            <Text style={{ color: c.muted }}>Olvidé mi contraseña</Text>
          </Pressable>

          <Text style={[styles.server, { color: API_URL ? c.muted : c.danger }]}>
            {API_URL ? `Servidor: ${API_URL}` : 'Esta versión no tiene configurada la dirección del servidor.'}
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 30, fontWeight: '800', textAlign: 'center' },
  subtitle: { fontSize: 15, textAlign: 'center', marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  button: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  link: { alignItems: 'center', paddingVertical: 8 },
  google: { borderWidth: 1 },
  or: { textAlign: 'center' },
  server: { fontSize: 12, textAlign: 'center', marginTop: 8 },
});
