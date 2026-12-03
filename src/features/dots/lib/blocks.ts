// What the app draws under a dot's answer and as a line in its chat, as the server saves it in
// dot_messages.meta (supabase/functions/_shared/dots/nutrition.ts).

export interface Macros {
  kcal: number;
  /** Grams. */
  protein: number;
  carbs: number;
  fat: number;
}

export interface EntryLine {
  time: string;
  name: string;
  kcal: number;
}

export type Block =
  /** "Eingetragen": the energy and macros of what this answer logged. */
  | { type: 'logged'; added: Macros }
  /** "Fehlt noch": the day's targets, what was eaten before this answer and what it added. */
  | { type: 'remaining'; targets: Macros; before: Macros; added: Macros }
  /** A day's entries as a list. */
  | { type: 'entries'; date: string; entries: EntryLine[]; kcal: number }
  /** A day against its targets, one bar each. */
  | { type: 'recap'; date: string; eaten: Macros; targets: Macros };

/** A line in the chat, such as "Routine angelegt". */
export type DotEvent =
  | {
      event: 'routine_created' | 'routine_updated' | 'routine_deleted';
      title: string;
      time: string;
      weekdays: string | null;
    }
  | { event: 'targets_set'; targets: Macros };

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

const isMacros = (value: unknown): value is Macros =>
  isObject(value) &&
  typeof value.kcal === 'number' &&
  typeof value.protein === 'number' &&
  typeof value.carbs === 'number' &&
  typeof value.fat === 'number';

const isEntryLine = (value: unknown): value is EntryLine =>
  isObject(value) &&
  typeof value.time === 'string' &&
  typeof value.name === 'string' &&
  typeof value.kcal === 'number';

function toBlock(value: unknown): Block | null {
  if (!isObject(value)) return null;
  const { type, date } = value;
  if (type === 'logged') return isMacros(value.added) ? { type, added: value.added } : null;
  if (type === 'remaining') {
    const { targets, before, added } = value;
    return isMacros(targets) && isMacros(before) && isMacros(added)
      ? { type, targets, before, added }
      : null;
  }
  if (typeof date !== 'string') return null;
  if (type === 'entries') {
    const { entries, kcal } = value;
    return Array.isArray(entries) && entries.every(isEntryLine) && typeof kcal === 'number'
      ? { type, date, entries, kcal }
      : null;
  }
  if (type === 'recap') {
    const { eaten, targets } = value;
    return isMacros(eaten) && isMacros(targets) ? { type, date, eaten, targets } : null;
  }
  return null;
}

/** The blocks under an answer; one this version doesn't know is left out. */
export function toBlocks(meta: unknown): Block[] {
  if (!isObject(meta) || !Array.isArray(meta.blocks)) return [];
  return meta.blocks.map(toBlock).filter((block) => block !== null);
}

/** An event message's data; null for one this version doesn't know. */
export function toEvent(meta: unknown): DotEvent | null {
  if (!isObject(meta)) return null;
  const { event } = meta;
  if (event === 'targets_set') {
    return isMacros(meta.targets) ? { event, targets: meta.targets } : null;
  }
  if (event === 'routine_created' || event === 'routine_updated' || event === 'routine_deleted') {
    const { title, time, weekdays } = meta;
    if (typeof title !== 'string' || typeof time !== 'string') return null;
    return { event, title, time, weekdays: typeof weekdays === 'string' ? weekdays : null };
  }
  return null;
}
