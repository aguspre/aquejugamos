import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/card';
import { useAuth } from '@/context/auth';
import { registerForPush } from '@/lib/push';
import { usePalette } from '@/lib/theme';

export default function AccountScreen() {
  const { firebaseUser, profile, signOut } = useAuth();
  const c = usePalette();
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const onRetryPush = async () => {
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
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <Text style={[styles.name, { color: c.text }]}>
          {profile?.displayName ?? firebaseUser?.displayName ?? 'Tu cuenta'}
        </Text>
        <Text style={{ color: c.muted }}>{firebaseUser?.email}</Text>
      </Card>

      <Card>
        <Text style={[styles.section, { color: c.text }]}>Avisos</Text>
        <Text style={{ color: c.muted }}>
          Te avisamos cuando se arma una juntada en tus grupos, cuando se elige el juego o se cancela, y
          cuando alguien registra una partida en la que jugaste.
        </Text>
        <Pressable accessibilityRole="button" onPress={onRetryPush} style={styles.inline}>
          <Text style={{ color: c.brand, fontWeight: '600' }}>Activar avisos en este dispositivo</Text>
        </Pressable>
        {pushStatus ? <Text style={{ color: c.muted }}>{pushStatus}</Text> : null}
      </Card>

      <Pressable
        accessibilityRole="button"
        onPress={() => void signOut()}
        style={[styles.button, { borderColor: c.danger }]}
      >
        <Text style={{ color: c.danger, fontWeight: '700' }}>Cerrar sesión</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  name: { fontSize: 18, fontWeight: '700' },
  section: { fontSize: 16, fontWeight: '700' },
  inline: { paddingVertical: 8 },
  button: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
});
