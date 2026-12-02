import { TICKET_SUBJECT_MAX } from '@/shared/lib/limits';

export { toMs } from '@/shared/lib/date';

/** First line of a message, used as the ticket subject. */
export const firstLine = (text: string) =>
  text.trim().split('\n')[0]?.trim().slice(0, TICKET_SUBJECT_MAX) ?? '';
