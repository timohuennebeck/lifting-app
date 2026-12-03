// What a dot knows about the user's food: the entries of a day, the day's targets, and the
// blocks the app draws under an answer (mirrored in src/features/dots/lib/blocks.ts). Plain
// TypeScript without Deno APIs.

export interface Macros {
  kcal: number;
  /** Grams. */
  protein: number;
  carbs: number;
  fat: number;
}

export interface FoodEntry extends Macros {
  id: string;
  /** The user's calendar day (YYYY-MM-DD) and local time ("13:05"). */
  date: string;
  time: string;
  name: string;
  amount: string | null;
}

/** What the app draws under an answer. */
export type Block =
  /** "Eingetragen": the energy and macros of what this answer logged. */
  | { type: 'logged'; added: Macros }
  /** "Fehlt noch": the day's targets, what was eaten before this answer and what it added. */
  | { type: 'remaining'; targets: Macros; before: Macros; added: Macros }
  /** A day's entries as a list. */
  | {
      type: 'entries';
      date: string;
      entries: { time: string; name: string; kcal: number }[];
      kcal: number;
    }
  /** A day against its targets, one bar each. */
  | { type: 'recap'; date: string; eaten: Macros; targets: Macros };

/** A line under an answer, such as "Routine angelegt". */
export type DotEventMeta =
  | {
      event: 'routine_created' | 'routine_updated' | 'routine_deleted';
      title: string;
      time: string;
      weekdays: string | null;
    }
  | { event: 'targets_set'; targets: Macros };

const round1 = (value: number) => Math.round(value * 10) / 10;

export const NO_MACROS: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export const totalsOf = (entries: Macros[]): Macros => ({
  kcal: Math.round(entries.reduce((sum, e) => sum + e.kcal, 0)),
  protein: round1(entries.reduce((sum, e) => sum + e.protein, 0)),
  carbs: round1(entries.reduce((sum, e) => sum + e.carbs, 0)),
  fat: round1(entries.reduce((sum, e) => sum + e.fat, 0)),
});

/** What is left of the targets; below zero once a target is passed. */
export const remainingOf = (targets: Macros, eaten: Macros): Macros => ({
  kcal: Math.round(targets.kcal - eaten.kcal),
  protein: round1(targets.protein - eaten.protein),
  carbs: round1(targets.carbs - eaten.carbs),
  fat: round1(targets.fat - eaten.fat),
});

/** food_entries rows as entries, ordered by time. */
export interface FoodRow {
  id: string;
  date: string;
  time: string;
  name: string;
  amount: string | null;
  kcal: number;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
}

export const toEntries = (rows: FoodRow[]): FoodEntry[] =>
  rows
    .map((r) => ({
      id: r.id,
      date: r.date,
      time: r.time,
      name: r.name,
      amount: r.amount,
      kcal: r.kcal,
      protein: Number(r.protein_g),
      carbs: Number(r.carbs_g),
      fat: Number(r.fat_g),
    }))
    .sort((a, b) => a.time.localeCompare(b.time));
