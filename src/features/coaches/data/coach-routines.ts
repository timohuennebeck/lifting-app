import { eq } from 'drizzle-orm';

import { drizzle } from '@/shared/data/powersync/database';
import { coachRoutines } from '@/shared/data/powersync/schema';
import { type RowOf, useDrizzleQuery } from '@/shared/data/use-drizzle-query';

import { coachesKeys } from './coaches-keys';

/** A message a coach sends at a set time. */
export interface CoachRoutine {
  id: string;
  title: string;
  /** "20:00", and the weekdays as ISO digits ("135"); null: every day. */
  time: string;
  weekdays: string | null;
  enabled: boolean;
}

const routinesQuery = (coachId: string) =>
  drizzle
    .select()
    .from(coachRoutines)
    .where(eq(coachRoutines.coach_id, coachId))
    .orderBy(coachRoutines.created_at, coachRoutines.id);

const toRoutines = (rows: RowOf<typeof routinesQuery>[]): CoachRoutine[] =>
  rows.map((r) => ({
    id: r.id,
    title: r.title,
    time: r.time,
    weekdays: r.weekdays,
    enabled: r.enabled,
  }));

/** A coach's routines in the order they were made. */
export function useCoachRoutines(coachId: string) {
  return useDrizzleQuery({
    queryKey: coachesKeys.routines(coachId).queryKey,
    query: routinesQuery(coachId),
    map: toRoutines,
  });
}

/** Turns a routine on or off; the coach makes, changes and deletes them in the chat. */
export const setRoutineEnabled = (routineId: string, enabled: boolean) =>
  drizzle.update(coachRoutines).set({ enabled }).where(eq(coachRoutines.id, routineId));
