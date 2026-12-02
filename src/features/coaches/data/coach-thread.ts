import { eq } from 'drizzle-orm';

import { parseJson } from '@/shared/data/json';
import { drizzle } from '@/shared/data/powersync/database';
import { coachThreadMessages } from '@/shared/data/powersync/schema';
import { type RowOf, useDrizzleQuery } from '@/shared/data/use-drizzle-query';
import { getOrInsert } from '@/shared/lib/map';

import { type Block, type CoachEvent, toBlocks, toEvent } from '../lib/blocks';
import { coachesKeys } from './coaches-keys';

/** A saved row of a coach's chat. */
export type ThreadMessage =
  | { type: 'user'; id: string; createdAt: string; text: string; photos: string[] }
  | {
      type: 'coach';
      id: string;
      createdAt: string;
      text: string;
      blocks: Block[];
      /** The coach wrote by itself: a routine or a check-in. */
      unprompted: boolean;
      /** Its first message, under "Coach erstellt". */
      intro: boolean;
    }
  | { type: 'event'; id: string; createdAt: string; event: CoachEvent };

const threadQuery = (coachId: string) =>
  drizzle
    .select()
    .from(coachThreadMessages)
    .where(eq(coachThreadMessages.coach_id, coachId))
    .orderBy(coachThreadMessages.created_at, coachThreadMessages.id);

type Row = RowOf<typeof threadQuery>;

function toMessage(r: Row): ThreadMessage | null {
  const meta = parseJson<unknown>(r.meta, null);
  if (r.kind === 'event') {
    const event = toEvent(meta);
    return event && { type: 'event', id: r.id, createdAt: r.created_at, event };
  }
  if (r.role === 'user') {
    return {
      type: 'user',
      id: r.id,
      createdAt: r.created_at,
      text: r.content,
      photos: parseJson<string[]>(r.attachments, []),
    };
  }
  return {
    type: 'coach',
    id: r.id,
    createdAt: r.created_at,
    text: r.content,
    blocks: toBlocks(meta),
    unprompted: r.origin === 'routine' || r.origin === 'checkin',
    intro: r.origin === 'intro',
  };
}

/** Each saved message, read once: a message never changes, so its blocks don't draw again. */
const messages = new Map<string, ThreadMessage | null>();

const toMessages = (rows: Row[]): ThreadMessage[] =>
  rows
    .map((r) => getOrInsert(messages, r.id, () => toMessage(r)) ?? toMessage(r))
    .filter((m) => m !== null);

/** A coach's chat, oldest first; an event this version doesn't know is left out. */
export function useCoachThread(coachId: string) {
  return useDrizzleQuery({
    queryKey: coachesKeys.thread(coachId).queryKey,
    query: threadQuery(coachId),
    map: toMessages,
  });
}
