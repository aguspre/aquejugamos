import { CheckCircle2, ListOrdered, MapPin, Repeat, Sparkles, Users, Vote, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ChoicePill, fieldInputClass } from '@/components/ui/ChoicePill';
import { DateTimeField } from '@/components/ui/DateTimeField';
import { ErrorNotice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { ApiError } from '@/core/api/client';
import { useAppState, type CreateSessionInput } from '@/core/context/AppStateContext';
import type { RecurrenceFrequency, VotingMode } from '@/core/types/domain';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

interface CreateSessionSheetProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CreateSessionInput) => Promise<void>;
}

export const VOTING_MODES: { id: VotingMode; title: string; subtitle: string; icon: LucideIcon }[] = [
  { id: 'single_choice', title: 'Voto simple', subtitle: '1 voto por persona. Rápido y directo.', icon: CheckCircle2 },
  { id: 'multi_vote', title: 'Multi-voto', subtitle: 'Cada asistente elige hasta N juegos.', icon: Vote },
  { id: 'ranked_top3', title: 'Top 3 Rankeado', subtitle: '1° suma 3 pts, 2° suma 2 pts, 3° suma 1 pt.', icon: ListOrdered },
];

const RECURRENCE_OPTIONS: { id: RecurrenceFrequency | null; label: string }[] = [
  { id: null, label: 'Una sola vez' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'biweekly', label: 'Quincenal' },
  { id: 'monthly', label: 'Mensual' },
];

export const PROPOSAL_LIMITS = [null, 1, 2, 3, 4, 5] as const;

function defaultDateTime(): Date {
  const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  d.setHours(21, 0, 0, 0);
  return d;
}

export function FieldLabel({ icon, children }: { icon?: LucideIcon; children: string }) {
  return (
    <View className="flex-row items-center gap-1">
      {icon ? <Icon icon={icon} className="h-3.5 w-3.5 text-ink-muted" /> : null}
      <Text className="text-xs font-bold text-ink-muted">{children}</Text>
    </View>
  );
}

export function ProposalLimitPicker({
  value,
  onChange,
  hint,
  icon,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
  hint: string;
  icon?: LucideIcon;
}) {
  return (
    <View className="gap-2 rounded-xl border border-border bg-canvas/70 px-3.5 py-3">
      <View>
        <View className="flex-row items-center gap-1">
          {icon ? <Icon icon={icon} className="h-3.5 w-3.5 text-forest-600" /> : null}
          <Text className="text-xs font-semibold text-ink">Límite de propuestas por integrante</Text>
        </View>
        <Text className="text-[11px] text-ink-muted">{hint}</Text>
      </View>
      <View accessibilityLabel="Límite de propuestas por integrante" className="flex-row flex-wrap items-center gap-1.5">
        {PROPOSAL_LIMITS.map((limit) => (
          <ChoicePill
            key={limit === null ? 'unlimited' : limit}
            label={limit === null ? 'Sin límite' : String(limit)}
            active={value === limit}
            onPress={() => onChange(limit)}
            accessibilityLabel={
              limit === null
                ? 'Sin límite de propuestas por integrante'
                : `Máximo ${limit} ${limit === 1 ? 'propuesta' : 'propuestas'} por integrante`
            }
          />
        ))}
      </View>
    </View>
  );
}

export function CreateSessionSheet({ open, onClose, onCreate }: CreateSessionSheetProps) {
  const { groups, activeGroup } = useAppState();
  const [title, setTitle] = useState('');
  const [dateTime, setDateTime] = useState(defaultDateTime);
  const [location, setLocation] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(activeGroup?.id ?? '__direct__');
  const [votingMode, setVotingMode] = useState<VotingMode>('multi_vote');
  const [maxVotesPerUser, setMaxVotesPerUser] = useState(3);
  const [maxProposalsPerUser, setMaxProposalsPerUser] = useState<number | null>(null);
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<RecurrenceFrequency | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedGroupId(activeGroup?.id ?? '__direct__');
      setMaxProposalsPerUser(null);
      setRecurrenceFrequency(null);
      setError(null);
    }
  }, [open, activeGroup?.id]);

  const handleSubmit = async () => {
    if (title.trim().length < 2) {
      setError('El título debe tener al menos 2 caracteres.');
      return;
    }
    const chosenGroup = selectedGroupId === '__direct__' ? null : (groups.find((g) => g.id === selectedGroupId) ?? null);
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        title: title.trim(),
        scheduledAt: dateTime.toISOString(),
        location: location.trim() || 'Lugar a confirmar',
        groupId: chosenGroup?.id ?? null,
        groupName: chosenGroup?.name ?? 'Invitación abierta por link',
        votingMode,
        maxVotesPerUser,
        maxProposalsPerUser,
        recurrenceFrequency: chosenGroup ? recurrenceFrequency : null,
      });
      setTitle('');
      setLocation('');
      setMaxProposalsPerUser(null);
      setRecurrenceFrequency(null);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo crear la juntada');
    } finally {
      setSubmitting(false);
    }
  };

  const cardClass = (active: boolean) =>
    cx('rounded-xl border p-3', active ? 'border-forest-600 bg-forest-50/80' : 'border-border bg-canvas/50');

  return (
    <Sheet
      open={open}
      onClose={onClose}
      locked={submitting}
      eyebrow="Organizar mesa"
      title="Nueva Juntada"
      tall
      footer={
        <View className="flex-row items-center justify-end gap-2.5">
          <Press onPress={onClose} disabled={submitting} className="min-h-11 justify-center rounded-xl border border-border bg-surface px-4">
            <Text className="text-sm font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            onPress={() => void handleSubmit()}
            disabled={submitting}
            className="min-h-11 flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-5"
          >
            {submitting ? <Spinner className="h-4 w-4 text-white" /> : null}
            <Text className="text-sm font-bold text-white">Crear juntada y abrir sala</Text>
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
          placeholder="Ej. Viernes de Euros + Empanadas"
          maxLength={120}
          autoFocus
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
          placeholder="Depto de Agus / Club..."
          maxLength={200}
          className={fieldInputClass}
        />
      </View>

      <View className="gap-2">
        <FieldLabel icon={Users}>Grupo o invitación</FieldLabel>
        <View className="gap-2">
          {groups.map((group) => {
            const active = selectedGroupId === group.id;
            return (
              <Press
                key={group.id}
                haptic
                onPress={() => setSelectedGroupId(group.id)}
                accessibilityState={{ selected: active }}
                className={cardClass(active)}
              >
                <Text numberOfLines={1} className="text-sm font-bold text-ink">
                  {group.name}
                </Text>
                <Text className="mt-0.5 text-[11px] text-ink-muted">
                  Invitar a los {group.members.filter((m) => !m.isManaged).length} miembros
                </Text>
              </Press>
            );
          })}
          <Press
            haptic
            onPress={() => {
              setSelectedGroupId('__direct__');
              setRecurrenceFrequency(null);
            }}
            accessibilityState={{ selected: selectedGroupId === '__direct__' }}
            className={cardClass(selectedGroupId === '__direct__')}
          >
            <Text className="text-sm font-bold text-ink">Link directo (sin grupo)</Text>
            <Text className="mt-0.5 text-[11px] text-ink-muted">Compartir token por WhatsApp</Text>
          </Press>
        </View>
      </View>

      <View className="gap-2 rounded-xl border border-border bg-canvas/70 px-3.5 py-3">
        <View>
          <View className="flex-row items-center gap-1.5">
            <Icon icon={Repeat} className="h-3.5 w-3.5 text-forest-600" />
            <Text className="text-xs font-semibold text-ink">Juntada recurrente</Text>
          </View>
          <Text className="text-[11px] text-ink-muted">
            {selectedGroupId === '__direct__'
              ? 'Elegí un grupo arriba para habilitar un link fijo recurrente.'
              : 'Mismo link fijo siempre: muestra la próxima fecha activa y guarda las anteriores en el historial.'}
          </Text>
        </View>
        <View accessibilityLabel="Frecuencia de repetición" className="flex-row flex-wrap items-center gap-1.5">
          {RECURRENCE_OPTIONS.map((option) => (
            <ChoicePill
              key={option.id ?? 'once'}
              label={option.label}
              active={recurrenceFrequency === option.id}
              disabled={selectedGroupId === '__direct__' && option.id !== null}
              onPress={() => setRecurrenceFrequency(option.id)}
              accessibilityLabel={
                option.id === null ? 'Juntada única sin repetición' : `Repetir de forma ${option.label.toLowerCase()}`
              }
            />
          ))}
        </View>
      </View>

      <View className="gap-2">
        <FieldLabel icon={Sparkles}>Regla de votación</FieldLabel>
        <View className="gap-2">
          {VOTING_MODES.map((option) => {
            const active = votingMode === option.id;
            return (
              <Press
                key={option.id}
                haptic
                onPress={() => setVotingMode(option.id)}
                accessibilityState={{ selected: active }}
                className={cx(
                  'flex-row items-start gap-3 rounded-xl border p-3',
                  active ? 'border-forest-600 bg-forest-50/80' : 'border-border bg-surface',
                )}
              >
                <View className={cx('mt-0.5 h-8 w-8 items-center justify-center rounded-lg', active ? 'bg-fill-forest' : 'bg-canvas-subtle')}>
                  <Icon icon={option.icon} className={cx('h-4 w-4', active ? 'text-white' : 'text-ink-muted')} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-bold text-ink">{option.title}</Text>
                  <Text className="text-xs text-ink-muted">{option.subtitle}</Text>
                </View>
              </Press>
            );
          })}
        </View>

        {votingMode === 'multi_vote' ? (
          <View className="mt-2 flex-row items-center justify-between rounded-xl border border-border bg-canvas/70 px-3.5 py-2.5">
            <Text className="flex-1 text-xs font-semibold text-ink">Máximo de votos por asistente</Text>
            <View className="flex-row items-center gap-1.5">
              {[2, 3, 4, 5].map((count) => (
                <ChoicePill key={count} square label={String(count)} active={maxVotesPerUser === count} onPress={() => setMaxVotesPerUser(count)} />
              ))}
            </View>
          </View>
        ) : null}

        <View className="mt-2">
          <ProposalLimitPicker
            value={maxProposalsPerUser}
            onChange={setMaxProposalsPerUser}
            hint="Opcional · Evita dispersar los votos entre demasiados juegos."
          />
        </View>
      </View>
    </Sheet>
  );
}
