import { eq } from 'drizzle-orm';

import { drizzle } from '@/shared/data/powersync/database';
import { dotRoutines } from '@/shared/data/powersync/schema';
import { type RowOf, useDrizzleQuery } from '@/shared/data/use-drizzle-query';

import { dotsKeys } from './dots-keys';

/** A message a dot sends at a set time. */
export interface DotRoutine {
  id: string;
  title: string;
  /** "20:00", and the weekdays as ISO digits ("135"); null: every day. */
  time: string;
  weekdays: string | null;
  enabled: boolean;
}

const routinesQuery = (dotId: string) =>
  drizzle
    .select()
    .from(dotRoutines)
    .where(eq(dotRoutines.dot_id, dotId))
    .orderBy(dotRoutines.created_at, dotRoutines.id);

const toRoutines = (rows: RowOf<typeof routinesQuery>[]): DotRoutine[] =>
  rows.map((r) => ({
    id: r.id,
    title: r.title,
    time: r.time,
    weekdays: r.weekdays,
    enabled: r.enabled,
  }));

/** A dot's routines in the order they were made. */
export function useDotRoutines(dotId: string) {
  return useDrizzleQuery({
    queryKey: dotsKeys.routines(dotId).queryKey,
    query: routinesQuery(dotId),
    map: toRoutines,
  });
}

/** Turns a routine on or off; the dot makes, changes and deletes them in the chat. */
export const setRoutineEnabled = (routineId: string, enabled: boolean) =>
  drizzle.update(dotRoutines).set({ enabled }).where(eq(dotRoutines.id, routineId));
