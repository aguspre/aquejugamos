import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Calendar } from 'lucide-react-native';
import { Platform, View } from 'react-native';
import { formatSessionDate } from '@/core/utils/formatDate';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

interface DateTimeFieldProps {
  value: Date;
  onChange: (next: Date) => void;
  disabled?: boolean;
  /** Solo fecha (sin hora), para el registro de partidas. */
  dateOnly?: boolean;
  maximumDate?: Date;
  accessibilityLabel?: string;
}

/**
 * Reemplazo del <input type="datetime-local"> de la web: en Android abre el
 * selector nativo de fecha y después el de hora.
 */
export function DateTimeField({ value, onChange, disabled, dateOnly, maximumDate, accessibilityLabel }: DateTimeFieldProps) {
  const label = dateOnly
    ? value.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : formatSessionDate(value.toISOString());

  if (Platform.OS !== 'android') {
    return (
      <View className="min-h-11 flex-row items-center rounded-xl border border-border bg-canvas/60 px-3">
        <DateTimePicker
          value={value}
          mode={dateOnly ? 'date' : 'datetime'}
          display="compact"
          maximumDate={maximumDate}
          disabled={disabled}
          locale="es-AR"
          onChange={(_, date) => {
            if (date) onChange(date);
          }}
        />
      </View>
    );
  }

  const open = () => {
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      maximumDate,
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        const picked = new Date(value);
        picked.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
        if (dateOnly) {
          onChange(picked);
          return;
        }
        DateTimePickerAndroid.open({
          value: picked,
          mode: 'time',
          is24Hour: true,
          onChange: (timeEvent, time) => {
            if (timeEvent.type !== 'set' || !time) {
              onChange(picked);
              return;
            }
            const withTime = new Date(picked);
            withTime.setHours(time.getHours(), time.getMinutes(), 0, 0);
            onChange(withTime);
          },
        });
      },
    });
  };

  return (
    <Press
      disabled={disabled}
      onPress={open}
      accessibilityLabel={accessibilityLabel ?? (dateOnly ? 'Fecha' : 'Fecha y hora')}
      accessibilityValue={{ text: label }}
      className="min-h-11 flex-row items-center gap-2 rounded-xl border border-border bg-canvas/60 px-3"
    >
      <Icon icon={Calendar} className="h-4 w-4 text-ink-subtle" />
      <Text className="flex-1 text-sm text-ink">{label}</Text>
    </Press>
  );
}
