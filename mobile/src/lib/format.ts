const DATE_TIME = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const DATE = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });

export function formatDateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}

export const SESSION_STATUS_LABEL: Record<string, string> = {
  planning: 'Planificando',
  voting: 'En votación',
  locked: 'Confirmada',
  completed: 'Terminada',
  cancelled: 'Cancelada',
};
