import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/card';
import { OfflineBanner } from '@/components/offline-banner';
import { ProfileForm } from '@/components/profile-form';
import { useAuth } from '@/context/auth';
import { STATUS_LABEL, useLibrary } from '@/lib/library';
import {
  discardOutboxItem,
  flushOutbox,
  retryOutboxItem,
  useOutbox,
  type OutboxItem,
} from '@/lib/offline/outbox';
import { registerForPush } from '@/lib/push';

/** Descripción corta de un cambio guardado en el celu. */
function describeOp(item: OutboxItem, gameName: (gameId: string) => string): string {
  const { op } = item;
  switch (op.kind) {
    case 'playLog.create':
      return `Partida de ${op.preview.gameName}`;
    case 'library.update':
      return `${gameName(op.gameId)}: pasar a "${STATUS_LABEL[op.status] ?? op.status}"`;
    case 'library.remove':
      return `${gameName(op.gameId)}: quitar de la ludoteca`;
  }
}
import { usePalette } from '@/lib/theme';

export default function AccountScreen() {
  const { firebaseUser, profile, signOut } = useAuth();
  const c = usePalette();
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const { items: outbox, syncing } = useOutbox();
  const library = useLibrary();
  const gameName = (gameId: string) => {
    const item = library.items?.find((i) => i.gameId === gameId);
    return item ? item.nameEs?.trim() || item.game.name : 'Un juego';
  };

  const confirmSignOut = () => {
    if (outbox.length === 0) return void onSignOut();
    Alert.alert(
      'Hay cambios sin enviar',
      `Tenés ${outbox.length} ${outbox.length === 1 ? 'cambio guardado' : 'cambios guardados'} en el celu que no llegaron al servidor. Si cerrás sesión, se pierden.`,
      [
        { text: 'Volver', style: 'cancel' },
        { text: 'Cerrar igual', style: 'destructive', onPress: () => void onSignOut() },
      ],
    );
  };

  const discard = (item: OutboxItem) =>
    Alert.alert('Descartar cambio', `${describeOp(item, gameName)}. ¿Lo descartás? No se va a enviar.`, [
      { text: 'Volver', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => void discardOutboxItem(item.id) },
    ]);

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
      <OfflineBanner />
      {outbox.length > 0 ? (
        <Card>
          <Text style={[styles.section, { color: c.text }]}>Cambios sin enviar</Text>
          <Text style={{ color: c.muted }}>
            Se mandan solos cuando hay conexión. Los que fallaron necesitan que decidas qué hacer.
          </Text>
          {outbox.map((item) => (
            <View key={item.id} style={[styles.outboxRow, { borderColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: '600' }}>{describeOp(item, gameName)}</Text>
              {item.status === 'failed' ? (
                <>
                  <Text style={{ color: c.danger }}>{item.lastError ?? 'No se pudo enviar.'}</Text>
                  <View style={styles.outboxActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Reintentar: ${describeOp(item, gameName)}`}
                      hitSlop={8}
                      onPress={() => void retryOutboxItem(item.id)}
                    >
                      <Text style={{ color: c.brand, fontWeight: '600' }}>Reintentar</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Descartar: ${describeOp(item, gameName)}`}
                      hitSlop={8}
                      onPress={() => discard(item)}
                    >
                      <Text style={{ color: c.danger, fontWeight: '600' }}>Descartar</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <Text style={{ color: c.muted }}>
                  {item.lastError ? `Esperando conexión (último intento: ${item.lastError})` : 'Esperando conexión'}
                </Text>
              )}
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: syncing, busy: syncing }}
            disabled={syncing}
            onPress={() => void flushOutbox()}
            style={styles.inline}
          >
            <Text style={{ color: c.brand, fontWeight: '600' }}>{syncing ? 'Enviando…' : 'Enviar ahora'}</Text>
          </Pressable>
        </Card>
      ) : null}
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
        onPress={confirmSignOut}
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
  outboxRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, marginTop: 8, gap: 4 },
  outboxActions: { flexDirection: 'row', gap: 20 },
  button: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
});
