import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { Card } from '@/components/card';
import { ProfileForm } from '@/components/profile-form';
import { useAuth } from '@/context/auth';
import { registerForPush } from '@/lib/push';
import { usePalette } from '@/lib/theme';

export default function AccountScreen() {
  const { firebaseUser, profile, signOut } = useAuth();
  const c = usePalette();
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const onSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const onRetryPush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushStatus('Activando…');
    try {
      const result = await registerForPush();
      setPushStatus(
        result.status === 'registered'
          ? 'Avisos activados en este dispositivo.'
          : result.status === 'denied'
            ? 'No diste permiso para notificaciones. Podés activarlo en los ajustes del teléfono.'
            : result.reason,
      );
    } catch (error) {
      setPushStatus(error instanceof Error ? error.message : 'No se pudieron activar los avisos.');
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={[styles.name, { color: c.text }]}>
          {profile?.displayName ?? firebaseUser?.displayName ?? 'Tu cuenta'}
        </Text>
        <Text style={{ color: c.muted }}>{firebaseUser?.email}</Text>
        {profile ? (
          <ProfileForm key={profile.id} user={profile} />
        ) : (
          <Text style={{ color: c.muted, marginTop: 8 }}>
            No se pudo cargar tu perfil. Si no tenés conexión, vas a poder editarlo cuando vuelva.
          </Text>
        )}
      </Card>

      <Card>
        <Text style={[styles.section, { color: c.text }]}>Avisos</Text>
        <Text style={{ color: c.muted }}>
          Te avisamos cuando se arma una juntada en tus grupos, cuando se elige el juego o se cancela, y
          cuando alguien registra una partida en la que jugaste.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: pushBusy, busy: pushBusy }}
          disabled={pushBusy}
          onPress={onRetryPush}
          style={styles.inline}
        >
          <Text style={{ color: c.brand, fontWeight: '600' }}>Activar avisos en este dispositivo</Text>
        </Pressable>
        {pushStatus ? <Text style={{ color: c.muted }}>{pushStatus}</Text> : null}
      </Card>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: signingOut, busy: signingOut }}
        disabled={signingOut}
        onPress={onSignOut}
        style={[styles.button, { borderColor: c.danger, opacity: signingOut ? 0.6 : 1 }]}
      >
        <Text style={{ color: c.danger, fontWeight: '700' }}>
          {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  name: { fontSize: 18, fontWeight: '700' },
  section: { fontSize: 16, fontWeight: '700' },
  inline: { paddingVertical: 8 },
  button: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
});
