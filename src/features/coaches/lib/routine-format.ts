import type { TFunction } from 'i18next';

import { formatDate } from '@/shared/lib/format';

/** "20:00" as the language writes a time of day ("8:00 PM"). */
function timeText(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return formatDate(new Date(2000, 0, 1, hours, minutes), { hour: '2-digit', minute: '2-digit' });
}

/** A weekday's short name by its ISO number (1 = Monday); 2001 began on a Monday. */
const weekdayText = (isoDay: number) => formatDate(new Date(2001, 0, isoDay), { weekday: 'short' });

/**
 * When a routine runs: "Täglich um 20:00" or "Mo, Mi, Fr um 20:00"; `inline` after other words
 * in a line ("Kalorien-Recap · täglich um 20:00").
 */
export function routineWhen(
  time: string,
  weekdays: string | null,
  t: TFunction<'coaches'>,
  inline = false,
) {
  if (!weekdays) {
    return t(inline ? 'routines.dailyInline' : 'routines.daily', { time: timeText(time) });
  }
  const days = [...weekdays].map((digit) => weekdayText(Number(digit))).join(', ');
  return t('routines.onDays', { days, time: timeText(time) });
}
