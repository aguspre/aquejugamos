import { MapPin, Sparkles } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { fieldInputClass } from '@/components/ui/ChoicePill';
import { DateTimeField } from '@/components/ui/DateTimeField';
import { ErrorNotice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { ApiError } from '@/core/api/client';
import type { UpdateSessionInput } from '@/core/context/AppStateContext';
import type { GameSession } from '@/core/types/domain';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';
import { FieldLabel, ProposalLimitPicker } from './CreateSessionSheet';

interface EditSessionSheetProps {
  session: GameSession | null;
  onClose: () => void;
  onSave: (sessionId: string, input: UpdateSessionInput) => Promise<void>;
}

export function EditSessionSheet({ session, onClose, onSave }: EditSessionSheetProps) {
  const initializedId = useRef<string | null>(null);
  const [title, setTitle] = useState('');
  const [dateTime, setDateTime] = useState(() => new Date());
  const [location, setLocation] = useState('');
  const [maxProposalsPerUser, setMaxProposalsPerUser] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) {
      initializedId.current = null;
      return;
    }
    if (initializedId.current === session.id) return;
    initializedId.current = session.id;
    setTitle(session.title);
    const parsed = new Date(session.scheduledAt);
    setDateTime(Number.isNaN(parsed.getTime()) ? new Date() : parsed);
    setLocation(session.location === 'Lugar a confirmar' ? '' : session.location);
    setMaxProposalsPerUser(session.maxProposalsPerUser ?? null);
    setError(null);
  }, [session]);

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  const handleSubmit = async () => {
    if (!session || submitting) return;
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      setError('El título debe tener al menos 2 caracteres.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSave(session.id, {
        title: trimmedTitle,
        scheduledAt: dateTime.toISOString(),
        location: location.trim() || null,
        maxProposalsPerUser,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudieron guardar los cambios de la juntada.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      open={Boolean(session)}
      onClose={handleClose}
      locked={submitting}
      eyebrow="Editar juntada"
      title={session?.title ?? ''}
      footer={
        <View className="flex-row items-center justify-end gap-2.5">
          <Press onPress={handleClose} disabled={submitting} className="min-h-11 justify-center rounded-xl border border-border bg-surface px-4">
            <Text className="text-sm font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            onPress={() => void handleSubmit()}
            disabled={submitting}
            className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5"
          >
            {submitting ? <Spinner className="h-4 w-4 text-white" /> : null}
            <Text className="text-sm font-bold text-white">Guardar cambios</Text>
          </Press>
        </View>
      }
    >
      {error ? <ErrorNotice message={error} /> : null}
      <View className="gap-1.5">
        <FieldLabel>Título de la juntada</FieldLabel>
        <Input
          value={title}
          onChangeText={setTitle}
          editable={!submitting}
          maxLength={120}
          placeholder="Ej. Viernes de Euros + Empanadas"
          className={fieldInputClass}
        />
      </View>
      <View className="gap-1.5">
        <FieldLabel>Fecha y hora</FieldLabel>
        <DateTimeField value={dateTime} onChange={setDateTime} disabled={submitting} />
      </View>
      <View className="gap-1.5">
        <FieldLabel icon={MapPin}>Lugar</FieldLabel>
        <Input
          value={location}
          onChangeText={setLocation}
          editable={!submitting}
          maxLength={200}
          placeholder="Lugar a confirmar"
          className={fieldInputClass}
        />
      </View>
      <ProposalLimitPicker
        icon={Sparkles}
        value={maxProposalsPerUser}
        onChange={setMaxProposalsPerUser}
        hint="Opcional · Aplicará para nuevas propuestas."
      />
    </Sheet>
  );
}
