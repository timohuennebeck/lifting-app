import { useTranslation } from 'react-i18next';

import { DAY_MS, isSameDay, isYesterday, MINUTE_MS, toMs } from '@/shared/lib/date';
import { formatDate, formatShortDate, formatTime, formatWeekdayDate } from '@/shared/lib/format';

const isJustNow = (date: Date, now: Date) => now.getTime() - date.getTime() < 2 * MINUTE_MS;

/** Localized days and times for the coaches' list and chats. */
export function useThreadFormat() {
  const { t } = useTranslation('coaches');
  /** "Heute", "Gestern" or "Mi., 12. Sept." */
  function day(date: Date, now: Date) {
    if (isSameDay(date, now)) return t('chat.today');
    if (isYesterday(date, now)) return t('chat.yesterday');
    return formatWeekdayDate(date);
  }
  return {
    /** A row of the list: "14:30", "Gestern", "Mo." within a week, then "12. Sept." */
    rowWhen(iso: string) {
      const date = new Date(toMs(iso));
      const now = new Date();
      if (isSameDay(date, now)) return formatTime(date);
      if (isYesterday(date, now)) return t('chat.yesterday');
      if (now.getTime() - date.getTime() < 7 * DAY_MS)
        return formatDate(date, { weekday: 'short' });
      return formatShortDate(date);
    },
    /** Between a chat's days; with the time before a message the coach wrote by itself. */
    divider(ms: number, now: Date, withTime: boolean) {
      const date = new Date(ms);
      const label = day(date, now);
      return withTime ? t('chat.dayAt', { day: label, time: formatTime(date) }) : label;
    },
    /** In a line: "gerade eben", "heute 14:02", "gestern 21:04" or "12. Sept., 21:04". */
    eventWhen(iso: string, now: Date) {
      const date = new Date(toMs(iso));
      if (isJustNow(date, now)) return t('chat.justNow');
      if (isSameDay(date, now)) return t('chat.todayAt', { time: formatTime(date) });
      if (isYesterday(date, now)) return t('chat.yesterdayAt', { time: formatTime(date) });
      return formatDate(date, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    },
  };
}
