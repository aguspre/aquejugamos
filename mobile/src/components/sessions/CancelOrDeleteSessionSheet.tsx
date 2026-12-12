import { Ban, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ErrorNotice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { ApiError } from '@/core/api/client';
import type { GameSession } from '@/core/types/domain';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

interface CancelOrDeleteSessionSheetProps {
  session: GameSession | null;
  onClose: () => void;
  onCancelSession?: (session: GameSession) => Promise<void>;
  onDeleteSession: (session: GameSession) => Promise<void>;
}

export function CancelOrDeleteSessionSheet({ session, onClose, onCancelSession, onDeleteSession }: CancelOrDeleteSessionSheetProps) {
  const [busyAction, setBusyAction] = useState<'cancel' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setBusyAction(null);
  }, [session?.id]);

  const handleClose = () => {
    if (busyAction) return;
    onClose();
  };

  const canCancel = Boolean(session && onCancelSession && session.status !== 'cancelled' && session.status !== 'completed');

  const run = async (action: 'cancel' | 'delete') => {
    if (!session || busyAction) return;
    setBusyAction(action);
    setError(null);
    try {
      if (action === 'cancel') await onCancelSession?.(session);
      else await onDeleteSession(session);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : action === 'cancel'
            ? 'No se pudo cancelar la juntada.'
            : 'No se pudo eliminar la juntada.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Sheet
      open={Boolean(session)}
      onClose={handleClose}
      locked={Boolean(busyAction)}
      eyebrow={canCancel ? 'Cancelar o eliminar juntada' : 'Eliminar juntada'}
      title={session ? `“${session.title}”` : ''}
    >
      {error ? <ErrorNotice message={error} /> : null}
      {canCancel ? (
        <Text className="text-xs leading-relaxed text-ink-muted">
          Podés <Text className="text-xs font-bold text-ink-muted">cancelarla</Text> para que el grupo vea que no se va a
          realizar (y reabrirla si cambian de idea), o{' '}
          <Text className="text-xs font-bold text-ink-muted">eliminarla definitivamente</Text> si fue creada por error.
        </Text>
      ) : (
        <Text className="text-xs leading-relaxed text-ink-muted">
          Esta acción eliminará la juntada, sus propuestas y votos de forma permanente. Las partidas ya registradas en el
          historial se conservan.
        </Text>
      )}
      <View className="gap-2 pt-1">
        {canCancel ? (
          <Press
            disabled={Boolean(busyAction)}
            onPress={() => void run('cancel')}
            className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl border border-ochre-500/40 bg-ochre-50 px-4"
          >
            {busyAction === 'cancel' ? <Spinner className="h-4 w-4 text-ochre-700" /> : <Icon icon={Ban} className="h-4 w-4 text-ochre-700" />}
            <Text className="text-xs font-bold text-ochre-700">Cancelar juntada (mantener aviso)</Text>
          </Press>
        ) : null}
        <Press
          disabled={Boolean(busyAction)}
          onPress={() => void run('delete')}
          className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-fill-terracotta px-4"
        >
          {busyAction === 'delete' ? <Spinner className="h-4 w-4 text-white" /> : <Icon icon={Trash2} className="h-4 w-4 text-white" />}
          <Text className="text-xs font-bold text-white">Eliminar definitivamente</Text>
        </Press>
        <Press
          disabled={Boolean(busyAction)}
          onPress={handleClose}
          className="min-h-10 items-center justify-center rounded-xl border border-border bg-surface px-4"
        >
          <Text className="text-xs font-semibold text-ink-muted">Volver</Text>
        </Press>
      </View>
    </Sheet>
  );
}
