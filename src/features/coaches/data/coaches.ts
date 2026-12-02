import { and, desc, eq, sql } from 'drizzle-orm';

import { newId, nowIso, parseJson } from '@/shared/data/json';
import { drizzle } from '@/shared/data/powersync/database';
import { coaches, coachThreadMessages } from '@/shared/data/powersync/schema';
import { saveProfile } from '@/shared/data/profile';
import { type RowOf, useDrizzleQuery } from '@/shared/data/use-drizzle-query';

import { type CoachLook, toLook } from '../lib/looks';
import { clearCoachPhotos } from './coach-photos';
import { coachesKeys } from './coaches-keys';

export interface Coach extends CoachLook {
  id: string;
  name: string;
  createdAt: string;
}

/** A coach in the Coach tab, with what was last written in its chat. */
export interface CoachSummary extends Coach {
  last: {
    /** The message's text; empty when the user only sent photos. */
    text: string;
    photos: number;
    fromCoach: boolean;
    at: string;
  } | null;
  /** When the coach last wrote, for the "new message" mark. */
  lastCoachAt: string | null;
}

/** A column of the coach's newest message, for the query around it. */
const lastOf = (column: 'content' | 'created_at' | 'role' | 'attachments', role?: 'coach') =>
  sql<string | null>`${drizzle
    .select({ value: coachThreadMessages[column] })
    .from(coachThreadMessages)
    .where(
      and(
        eq(coachThreadMessages.coach_id, coaches.id),
        eq(coachThreadMessages.kind, 'message'),
        role ? eq(coachThreadMessages.role, role) : undefined,
      ),
    )
    .orderBy(desc(coachThreadMessages.created_at))
    .limit(1)}`;

const coachesQuery = () =>
  drizzle
    .select({
      id: coaches.id,
      name: coaches.name,
      shape: coaches.shape,
      color: coaches.color,
      createdAt: coaches.created_at,
      lastText: lastOf('content'),
      lastAt: lastOf('created_at'),
      lastRole: lastOf('role'),
      lastAttachments: lastOf('attachments'),
      lastCoachAt: lastOf('created_at', 'coach'),
    })
    .from(coaches);

/** The coach written with most recently first; a new one counts from when it was made. */
const toSummaries = (rows: RowOf<typeof coachesQuery>[]): CoachSummary[] =>
  rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      ...toLook(r.shape, r.color),
      createdAt: r.createdAt,
      last: r.lastAt
        ? {
            text: r.lastText ?? '',
            photos: parseJson<string[]>(r.lastAttachments, []).length,
            fromCoach: r.lastRole === 'coach',
            at: r.lastAt,
          }
        : null,
      lastCoachAt: r.lastCoachAt,
    }))
    .sort((a, b) => (b.last?.at ?? b.createdAt).localeCompare(a.last?.at ?? a.createdAt));

/** The user's coaches for the Coach tab. */
export function useCoaches() {
  return useDrizzleQuery({
    queryKey: coachesKeys.list.queryKey,
    query: coachesQuery(),
    map: toSummaries,
  });
}

const coachQuery = (coachId: string) =>
  drizzle.select().from(coaches).where(eq(coaches.id, coachId));

const firstCoach = (rows: RowOf<typeof coachQuery>[]): Coach | null =>
  rows[0]
    ? {
        id: rows[0].id,
        name: rows[0].name,
        ...toLook(rows[0].shape, rows[0].color),
        createdAt: rows[0].created_at,
      }
    : null;

/** One coach; null once it is deleted. */
export function useCoach(coachId: string) {
  return useDrizzleQuery({
    queryKey: coachesKeys.detail(coachId).queryKey,
    query: coachQuery(coachId),
    map: firstCoach,
  });
}

/** Makes a coach here; PowerSync uploads it. Returns its id. */
export async function createCoach(userId: string, name: string, look: CoachLook) {
  const id = newId();
  const now = nowIso();
  await drizzle.insert(coaches).values({
    id,
    user_id: userId,
    name: name.trim(),
    shape: look.shape,
    color: look.color,
    created_at: now,
    updated_at: now,
  });
  return id;
}

export async function updateCoach(coachId: string, name: string, look: CoachLook) {
  await drizzle
    .update(coaches)
    .set({ name: name.trim(), shape: look.shape, color: look.color, updated_at: nowIso() })
    .where(eq(coaches.id, coachId));
}

/**
 * Deletes a coach here; the server deletes its chat and routines with it (they sync away), and
 * the food it logged stays. A default coach stops being the default.
 */
export async function deleteCoach(userId: string, coachId: string, isDefault: boolean) {
  await drizzle.transaction(async (tx) => {
    if (isDefault) await saveProfile(userId, { defaultCoachId: null }, tx);
    await tx.delete(coaches).where(eq(coaches.id, coachId));
  });
  clearCoachPhotos(userId, coachId);
}

/** The coach the Action button opens; null for none. */
export const setDefaultCoach = (userId: string, coachId: string | null) =>
  saveProfile(userId, { defaultCoachId: coachId });
