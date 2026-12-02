import { and, desc, eq, sql } from 'drizzle-orm';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { newId, nowIso, parseJson } from '@/shared/data/json';
import { drizzle } from '@/shared/data/powersync/database';
import { dots, dotMessages } from '@/shared/data/powersync/schema';
import { saveProfile } from '@/shared/data/profile';
import { type RowOf, useDrizzleQuery } from '@/shared/data/use-drizzle-query';
import { toMs } from '@/shared/lib/date';

import { type DotLook, toLook } from '../lib/looks';
import { clearDotPhotos } from './dot-photos';
import { dotsKeys } from './dots-keys';

export interface Dot extends DotLook {
  id: string;
  name: string;
  /** The calorie dot every account starts with: it can't be deleted. */
  builtin: boolean;
  createdAt: string;
}

/** A dot in the Dots tab, with what was last written in its chat. */
export interface DotSummary extends Dot {
  last: {
    /** The message's text; empty when the user only sent photos. */
    text: string;
    photos: number;
    fromDot: boolean;
    at: string;
  } | null;
  /** When the dot last wrote, for the "new message" mark. */
  lastDotAt: string | null;
}

/** A column of the dot's newest message, for the query around it. */
const lastOf = (column: 'content' | 'created_at' | 'role' | 'attachments', role?: 'dot') =>
  sql<string | null>`${drizzle
    .select({ value: dotMessages[column] })
    .from(dotMessages)
    .where(
      and(
        eq(dotMessages.dot_id, dots.id),
        eq(dotMessages.kind, 'message'),
        role ? eq(dotMessages.role, role) : undefined,
      ),
    )
    .orderBy(desc(dotMessages.created_at))
    .limit(1)}`;

const dotsQuery = () =>
  drizzle
    .select({
      id: dots.id,
      name: dots.name,
      builtin: dots.builtin,
      shape: dots.shape,
      color: dots.color,
      createdAt: dots.created_at,
      lastText: lastOf('content'),
      lastAt: lastOf('created_at'),
      lastRole: lastOf('role'),
      lastAttachments: lastOf('attachments'),
      lastDotAt: lastOf('created_at', 'dot'),
    })
    .from(dots);

/** The dot written with most recently first; a new one counts from when it was made. */
const toSummaries = (rows: RowOf<typeof dotsQuery>[]): DotSummary[] =>
  rows
    .map((r) => ({
      id: r.id,
      name: r.name ?? '',
      builtin: !!r.builtin,
      ...toLook(r.shape, r.color),
      createdAt: r.createdAt,
      last: r.lastAt
        ? {
            text: r.lastText ?? '',
            photos: parseJson<string[]>(r.lastAttachments, []).length,
            fromDot: r.lastRole === 'dot',
            at: r.lastAt,
          }
        : null,
      lastDotAt: r.lastDotAt,
    }))
    .sort((a, b) => toMs(b.last?.at ?? b.createdAt) - toMs(a.last?.at ?? a.createdAt));

/** The built-in dot goes by "Kalorien" in the app language until the user names it. */
const named = <T extends Dot>(dot: T, builtinName: string): T =>
  dot.name ? dot : { ...dot, name: builtinName };

/** The user's dots for the Dots tab. */
export function useDots() {
  const { t } = useTranslation('dots');
  const builtinName = t('builtin.name');
  const result = useDrizzleQuery({
    queryKey: dotsKeys.list.queryKey,
    query: dotsQuery(),
    map: toSummaries,
  });
  const rows = result.data;
  const data = useMemo(() => rows?.map((dot) => named(dot, builtinName)), [rows, builtinName]);
  return { data, isLoading: result.isLoading, error: result.error };
}

const dotQuery = (dotId: string) => drizzle.select().from(dots).where(eq(dots.id, dotId));

const firstDot = (rows: RowOf<typeof dotQuery>[]): Dot | null =>
  rows[0]
    ? {
        id: rows[0].id,
        name: rows[0].name ?? '',
        builtin: !!rows[0].builtin,
        ...toLook(rows[0].shape, rows[0].color),
        createdAt: rows[0].created_at,
      }
    : null;

/** One dot; null once it is deleted. */
export function useDot(dotId: string) {
  const { t } = useTranslation('dots');
  const builtinName = t('builtin.name');
  const result = useDrizzleQuery({
    queryKey: dotsKeys.detail(dotId).queryKey,
    query: dotQuery(dotId),
    map: firstDot,
  });
  const row = result.data;
  const data = useMemo(() => (row ? named(row, builtinName) : row), [row, builtinName]);
  return { data, isLoading: result.isLoading, error: result.error };
}

/** Makes a dot here; PowerSync uploads it. Returns its id. */
export async function createDot(userId: string, name: string, look: DotLook) {
  const id = newId();
  const now = nowIso();
  await drizzle.insert(dots).values({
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

export async function updateDot(dotId: string, name: string, look: DotLook) {
  await drizzle
    .update(dots)
    .set({ name: name.trim(), shape: look.shape, color: look.color, updated_at: nowIso() })
    .where(eq(dots.id, dotId));
}

/**
 * Deletes a dot here; the server deletes its chat and routines with it (they sync away), and
 * the food it logged stays. A default dot stops being the default.
 */
export async function deleteDot(userId: string, dotId: string, isDefault: boolean) {
  await drizzle.transaction(async (tx) => {
    if (isDefault) await saveProfile(userId, { defaultDotId: null }, tx);
    await tx.delete(dots).where(eq(dots.id, dotId));
  });
  clearDotPhotos(userId, dotId);
}

/** The dot the Action button opens; null for none. */
export const setDefaultDot = (userId: string, dotId: string | null) =>
  saveProfile(userId, { defaultDotId: dotId });
