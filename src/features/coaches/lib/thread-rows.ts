import { toIsoDate, toMs } from '@/shared/lib/date';

import type { ThreadMessage } from '../data/coach-thread';

/** A chat's rows: its messages with a line between days. */
export type ThreadRow =
  /** A new day; `withTime` before a message the coach wrote by itself (a routine, a check-in). */
  | { type: 'divider'; key: string; at: number; withTime: boolean }
  | { type: 'message'; key: string; message: ThreadMessage };

/**
 * The saved messages with their day lines. The coach's first message has none: "Coach erstellt"
 * above it says when.
 */
export function threadRows(messages: ThreadMessage[]): ThreadRow[] {
  const rows: ThreadRow[] = [];
  let shownDay: string | null = null;
  messages.forEach((message, i) => {
    const at = toMs(message.createdAt);
    const day = toIsoDate(new Date(at));
    const unprompted = message.type === 'coach' && message.unprompted;
    const first = i === 0 && message.type === 'coach' && message.intro;
    if (!first && (day !== shownDay || unprompted)) {
      rows.push({ type: 'divider', key: `day-${message.id}`, at, withTime: unprompted });
    }
    shownDay = day;
    rows.push({ type: 'message', key: message.id, message });
  });
  return rows;
}
