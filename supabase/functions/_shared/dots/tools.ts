// What one of the user's dots can do besides writing: log and remove food, show a day, set
// the day's targets, say what it is for, keep routines, and look at the user's training with
// Kai's tools. A run works on a session held in memory: the tools change it and answer from it,
// and everything is saved together once the answer is complete (save_dot_reply). Plain
// TypeScript without Deno APIs.
import { type CoachData, type CoachUser, isDay } from '../coach/data.ts';
import { runTool as runTrainingTool, TOOLS as KAI_TOOLS } from '../coach/tools.ts';
import {
  DOT_PURPOSE_MAX,
  DOT_ROUTINES_MAX,
  FOOD_AMOUNT_MAX,
  FOOD_ITEMS_MAX,
  FOOD_NAME_MAX,
  ROUTINE_INSTRUCTION_MAX,
  ROUTINE_TITLE_MAX,
} from '../limits.ts';
import {
  type Block,
  type DotEventMeta,
  type FoodEntry,
  type Macros,
  remainingOf,
  totalsOf,
} from './nutrition.ts';
import { isTime, nextRun } from './schedule.ts';

export interface RoutineState {
  id: string;
  title: string;
  instruction: string;
  /** "20:00" in `timeZone`; `weekdays` as ISO digits ("135"), null: every day. */
  time: string;
  weekdays: string | null;
  timeZone: string;
  enabled: boolean;
  nextRunAt: string;
}

export type RoutineOp =
  { op: 'create' | 'update'; routine: RoutineState } | { op: 'delete'; id: string };

export interface DotSession {
  /** The user's day, time zone, units and language, and their local time now ("13:05"). */
  user: CoachUser & { nowTime: string };
  now: Date;
  dot: { id: string; name: string };
  /** As saved before this run. */
  purpose: string | null;
  targets: Macros | null;
  /** Every set of targets so far with the day it applies from, oldest first. */
  targetHistory: { date: string; targets: Macros }[];
  /** The dot's routines with this run's changes. */
  routines: RoutineState[];
  /** The entries of the days looked at, with this run's changes. */
  days: Map<string, FoodEntry[]>;
  loadDay: (date: string) => Promise<FoodEntry[]>;
  /** The user's training as Kai reads it, loaded when a tool first needs it. */
  loadTraining: () => Promise<{ data: CoachData; overview: string }>;
  newId: () => string;

  // What this run changed, saved with its answer.
  added: FoodEntry[];
  removed: string[];
  /** A removal changed today's total. */
  todayChanged: boolean;
  newTargets: Macros | null;
  newPurpose: string | null;
  routineOps: RoutineOp[];
  events: DotEventMeta[];
  /** A day the answer shows as a list or a recap. */
  shown: Block | null;
}

type Args = Record<string, unknown>;
type Result = Record<string, unknown>;

const tool = (name: string, description: string, properties: Record<string, unknown>) => ({
  type: 'function',
  name,
  description,
  strict: true,
  parameters: {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
});

const DATE = {
  type: ['string', 'null'],
  description: 'The day as YYYY-MM-DD; null for today.',
};
const TIME = { type: 'string', description: 'Local time of day, 24 h, as HH:MM, e.g. "20:00".' };
const WEEKDAYS = {
  type: ['array', 'null'],
  items: { type: 'integer' },
  description: 'ISO weekdays it runs on (1 = Monday … 7 = Sunday); null for every day.',
};
const ROUTINE_TITLE = {
  type: 'string',
  description: `Short name in the user's language, at most ${ROUTINE_TITLE_MAX} characters, e.g. "Kalorien-Recap".`,
};
const ROUTINE_INSTRUCTION = {
  type: 'string',
  description:
    'What you should write each time it runs, as a note to yourself in English, at most ' +
    `${ROUTINE_INSTRUCTION_MAX} characters, e.g. "Recap of today's calories and macros against the targets."`,
};

/** Kai's tools a dot may use: they read the user's training and change nothing. */
const TRAINING_TOOLS = new Set([
  'trend',
  'compare',
  'period_vs_average',
  'calendar',
  'distribution',
  'workouts',
]);

export const DOT_TOOLS = [
  tool(
    'log_food',
    'Logs what the user ate or drank, one item per food, with your estimate of its energy and ' +
      'macros. Returns what the items come to together (logged_total), for your answer; the ' +
      'app then shows what is left of the day under it.',
    {
      items: {
        type: 'array',
        description: `1 to ${FOOD_ITEMS_MAX} foods.`,
        items: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'The food in the user\'s language, e.g. "Hühnchen mit Brokkoli".',
            },
            amount: {
              type: ['string', 'null'],
              description: 'How much, as said or estimated: "200 g", "2 slices"; null if unknown.',
            },
            kcal: { type: 'integer' },
            protein_g: { type: 'number' },
            carbs_g: { type: 'number' },
            fat_g: { type: 'number' },
          },
          required: ['name', 'amount', 'kcal', 'protein_g', 'carbs_g', 'fat_g'],
          additionalProperties: false,
        },
      },
      date: DATE,
      time: {
        type: ['string', 'null'],
        description: 'When it was eaten, local time as HH:MM; null for now.',
      },
    },
  ),
  tool(
    'remove_food',
    'Removes logged entries, e.g. to correct one: remove it and log it again with log_food.',
    {
      entry_ids: {
        type: 'array',
        items: { type: 'string' },
        description: "Entry ids from today's entries in the context or from food_day.",
      },
    },
  ),
  tool(
    'food_day',
    "Reads a day's entries with their ids, its total and what is left of the targets. With " +
      '"list" the app shows the entries under your answer, with "summary" the day against its ' +
      'targets as bars.',
    {
      date: DATE,
      show: { type: 'string', enum: ['list', 'summary', 'none'] },
    },
  ),
  tool(
    'set_targets',
    "Sets the user's daily targets once you know enough to work them out, or when they ask to " +
      'change them. They apply from today on; earlier days keep the targets they had.',
    {
      kcal: { type: 'integer' },
      protein_g: { type: 'integer' },
      carbs_g: { type: 'integer' },
      fat_g: { type: 'integer' },
    },
  ),
  tool(
    'set_purpose',
    'Saves what you are for, once your name or the user made it clear. Call it again when the ' +
      'user gives you another job.',
    {
      purpose: {
        type: 'string',
        description: 'A few words in English, e.g. "Calories and macros", "Training reminders".',
      },
    },
  ),
  tool(
    'create_routine',
    'Makes a routine: a message you send by yourself at a set time, also while the app is closed.',
    { title: ROUTINE_TITLE, instruction: ROUTINE_INSTRUCTION, time: TIME, weekdays: WEEKDAYS },
  ),
  tool('update_routine', 'Changes a routine; give every field, also those that stay.', {
    id: { type: 'string', description: 'The routine id from the context.' },
    title: ROUTINE_TITLE,
    instruction: ROUTINE_INSTRUCTION,
    time: TIME,
    weekdays: WEEKDAYS,
  }),
  tool('delete_routine', 'Deletes a routine.', {
    id: { type: 'string', description: 'The routine id from the context.' },
  }),
  tool(
    'training_overview',
    "Reads the user's training: their plan with its workouts, their saved workouts and the " +
      'exercises they have done with their ids. Call it before the other training tools.',
    {},
  ),
  ...KAI_TOOLS.filter((t) => TRAINING_TOOLS.has(t.name)),
];

const failed = (error: string) => ({ error });

const round1 = (value: number) => Math.round(value * 10) / 10;

const textOf = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';

/** A number from the model within a range; null if it isn't one. */
function numberIn(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

export const targetsOf = (session: DotSession) => session.newTargets ?? session.targets;

/**
 * The targets a day is measured against: the newest set that applied on it, this run's from
 * today on. A day before the first targets takes the first, so a new user can look back too.
 */
export function targetsOn(session: DotSession, date: string): Macros | null {
  const sets = session.newTargets
    ? [...session.targetHistory, { date: session.user.today, targets: session.newTargets }]
    : session.targetHistory;
  return (sets.findLast((set) => set.date <= date) ?? sets.at(0))?.targets ?? null;
}

const byTime = (a: FoodEntry, b: FoodEntry) => a.time.localeCompare(b.time);

/** A day's entries as they are in this run; read once. */
async function dayOf(session: DotSession, date: string) {
  let entries = session.days.get(date);
  if (!entries) {
    entries = await session.loadDay(date);
    session.days.set(date, entries);
  }
  return entries;
}

/** Macros as the model reads them. */
const shownMacros = (m: Macros) => ({
  kcal: m.kcal,
  protein_g: m.protein,
  carbs_g: m.carbs,
  fat_g: m.fat,
});

/** A day's total and, with targets, what is left of them. */
function dayNumbers(session: DotSession, entries: FoodEntry[], date: string) {
  const total = totalsOf(entries);
  const targets = targetsOn(session, date);
  return {
    day_total: shownMacros(total),
    targets: targets ? shownMacros(targets) : null,
    remaining: targets ? shownMacros(remainingOf(targets, total)) : null,
  };
}

function dateOf(session: DotSession, value: unknown) {
  const date = value == null ? session.user.today : value;
  if (!isDay(date)) return failed('date must be YYYY-MM-DD or null.');
  if (date > session.user.today) return failed('date is in the future.');
  return date;
}

async function logFood(args: Args, session: DotSession): Promise<Result> {
  const items = Array.isArray(args.items) ? (args.items as Args[]) : [];
  if (!items.length) return failed('items is empty.');
  if (items.length > FOOD_ITEMS_MAX) return failed(`At most ${FOOD_ITEMS_MAX} items at once.`);
  const date = dateOf(session, args.date);
  if (typeof date !== 'string') return date;
  const today = date === session.user.today;
  const time = args.time == null ? (today ? session.user.nowTime : '12:00') : args.time;
  if (!isTime(time)) return failed('time must be HH:MM (24 h) or null.');

  const entries: FoodEntry[] = [];
  for (const item of items) {
    const name = textOf(item.name, FOOD_NAME_MAX);
    const kcal = numberIn(item.kcal, 0, 10_000);
    const protein = numberIn(item.protein_g, 0, 1000);
    const carbs = numberIn(item.carbs_g, 0, 2000);
    const fat = numberIn(item.fat_g, 0, 1000);
    if (!name) return failed('Every item needs a name.');
    if (kcal === null || protein === null || carbs === null || fat === null) {
      return failed(`"${name}": kcal, protein_g, carbs_g and fat_g must be numbers from 0.`);
    }
    entries.push({
      id: session.newId(),
      date,
      time,
      name,
      amount: textOf(item.amount, FOOD_AMOUNT_MAX) || null,
      kcal: Math.round(kcal),
      protein: round1(protein),
      carbs: round1(carbs),
      fat: round1(fat),
    });
  }
  const day = await dayOf(session, date);
  day.push(...entries);
  day.sort(byTime);
  session.added.push(...entries);
  const total = totalsOf(entries);
  return {
    logged: entries.map((e) => ({ id: e.id, name: e.name, kcal: e.kcal })),
    // In whole grams, as the answer names them.
    logged_total: {
      kcal: total.kcal,
      protein_g: Math.round(total.protein),
      carbs_g: Math.round(total.carbs),
      fat_g: Math.round(total.fat),
    },
    date,
    ...dayNumbers(session, day, date),
  };
}

function removeFood(args: Args, session: DotSession): Result {
  const ids = Array.isArray(args.entry_ids) ? args.entry_ids.map(String) : [];
  if (!ids.length) return failed('entry_ids is empty.');
  const known = new Map([...session.days.values()].flat().map((e) => [e.id, e]));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) {
    return failed(
      `Unknown entry ids: ${unknown.join(', ')}. For another day call food_day with its date first.`,
    );
  }
  for (const id of new Set(ids)) {
    const entry = known.get(id)!;
    const day = session.days.get(entry.date)!;
    day.splice(day.indexOf(entry), 1);
    // One this run logged was never saved: it just goes.
    const fresh = session.added.indexOf(entry);
    if (fresh >= 0) session.added.splice(fresh, 1);
    else session.removed.push(id);
    if (entry.date === session.user.today) session.todayChanged = true;
  }
  const today = session.days.get(session.user.today) ?? [];
  return { removed: ids.length, today: dayNumbers(session, today, session.user.today) };
}

async function foodDay(args: Args, session: DotSession): Promise<Result> {
  const date = dateOf(session, args.date);
  if (typeof date !== 'string') return date;
  const entries = await dayOf(session, date);
  const total = totalsOf(entries);
  const targets = targetsOn(session, date);
  if (args.show === 'summary' && targets) {
    session.shown = { type: 'recap', date, eaten: total, targets };
  } else if (args.show === 'list' || args.show === 'summary') {
    session.shown = {
      type: 'entries',
      date,
      entries: entries.map((e) => ({ time: e.time, name: e.name, kcal: e.kcal })),
      kcal: total.kcal,
    };
  }
  return {
    date,
    entries: entries.map((e) => ({
      id: e.id,
      time: e.time,
      name: e.name,
      amount: e.amount,
      ...shownMacros(e),
    })),
    ...dayNumbers(session, entries, date),
    ...(args.show === 'summary' && !targets
      ? { note: 'No targets are set yet, so the app shows the entries as a list.' }
      : {}),
  };
}

function setTargets(args: Args, session: DotSession): Result {
  const kcal = numberIn(args.kcal, 1200, 6000);
  const protein = numberIn(args.protein_g, 20, 400);
  const carbs = numberIn(args.carbs_g, 0, 1000);
  const fat = numberIn(args.fat_g, 20, 300);
  if (kcal === null) return failed('kcal must be between 1200 and 6000.');
  if (protein === null) return failed('protein_g must be between 20 and 400.');
  if (carbs === null) return failed('carbs_g must be between 0 and 1000.');
  if (fat === null) return failed('fat_g must be between 20 and 300.');
  const targets = {
    kcal: Math.round(kcal),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
  };
  session.newTargets = targets;
  session.events = session.events.filter((e) => e.event !== 'targets_set');
  session.events.push({ event: 'targets_set', targets });
  return { saved: shownMacros(targets) };
}

function setPurpose(args: Args, session: DotSession): Result {
  const purpose = textOf(args.purpose, DOT_PURPOSE_MAX);
  if (!purpose) return failed('purpose is empty.');
  session.newPurpose = purpose;
  return { saved: purpose };
}

/** A routine's fields from the model, or what is wrong with them. */
function routineFields(args: Args) {
  const title = textOf(args.title, ROUTINE_TITLE_MAX);
  const instruction = textOf(args.instruction, ROUTINE_INSTRUCTION_MAX);
  if (!title) return failed('title is empty.');
  if (!instruction) return failed('instruction is empty.');
  if (!isTime(args.time)) return failed('time must be HH:MM (24 h), e.g. "20:00".');
  let weekdays: string | null = null;
  if (args.weekdays != null) {
    const days = Array.isArray(args.weekdays) ? args.weekdays : [];
    if (!days.length || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
      return failed('weekdays must be null or numbers from 1 (Monday) to 7 (Sunday).');
    }
    const digits = [...new Set(days as number[])].sort().join('');
    weekdays = digits.length === 7 ? null : digits;
  }
  return { title, instruction, time: args.time, weekdays };
}

const routineEvent = (
  event: 'routine_created' | 'routine_updated' | 'routine_deleted',
  r: RoutineState,
): DotEventMeta => ({ event, title: r.title, time: r.time, weekdays: r.weekdays });

function createRoutine(args: Args, session: DotSession): Result {
  if (session.routines.length >= DOT_ROUTINES_MAX) {
    return failed(`A Dot keeps at most ${DOT_ROUTINES_MAX} routines; delete or change one.`);
  }
  const fields = routineFields(args);
  if ('error' in fields) return fields;
  const { timeZone } = session.user;
  const routine: RoutineState = {
    id: session.newId(),
    ...fields,
    timeZone,
    enabled: true,
    nextRunAt: nextRun(fields.time, fields.weekdays, timeZone, session.now).toISOString(),
  };
  session.routines.push(routine);
  session.routineOps.push({ op: 'create', routine });
  session.events.push(routineEvent('routine_created', routine));
  return { id: routine.id, next_run_at: routine.nextRunAt };
}

function updateRoutine(args: Args, session: DotSession): Result {
  const index = session.routines.findIndex((r) => r.id === args.id);
  if (index < 0) return failed('There is no routine with this id.');
  const fields = routineFields(args);
  if ('error' in fields) return fields;
  const { timeZone } = session.user;
  const routine: RoutineState = {
    ...session.routines[index],
    ...fields,
    timeZone,
    nextRunAt: nextRun(fields.time, fields.weekdays, timeZone, session.now).toISOString(),
  };
  session.routines[index] = routine;
  session.routineOps.push({ op: 'update', routine });
  session.events.push(routineEvent('routine_updated', routine));
  return { id: routine.id, next_run_at: routine.nextRunAt };
}

function deleteRoutine(args: Args, session: DotSession): Result {
  const index = session.routines.findIndex((r) => r.id === args.id);
  if (index < 0) return failed('There is no routine with this id.');
  const [routine] = session.routines.splice(index, 1);
  session.routineOps.push({ op: 'delete', id: routine.id });
  session.events.push(routineEvent('routine_deleted', routine));
  return { deleted: routine.title };
}

/** Runs a tool the model called; a mistake in the call comes back as `error` for it to fix. */
export async function runDotTool(
  name: string,
  args: unknown,
  session: DotSession,
): Promise<Result> {
  if (!args || typeof args !== 'object') return failed('The arguments are missing.');
  const input = args as Args;
  switch (name) {
    case 'log_food':
      return logFood(input, session);
    case 'remove_food':
      return removeFood(input, session);
    case 'food_day':
      return foodDay(input, session);
    case 'set_targets':
      return setTargets(input, session);
    case 'set_purpose':
      return setPurpose(input, session);
    case 'create_routine':
      return createRoutine(input, session);
    case 'update_routine':
      return updateRoutine(input, session);
    case 'delete_routine':
      return deleteRoutine(input, session);
    case 'training_overview':
      return { overview: (await session.loadTraining()).overview };
    default: {
      if (!TRAINING_TOOLS.has(name)) return failed(`There is no tool "${name}".`);
      const { data } = await session.loadTraining();
      // Kai draws a chart from these; a dot's chat has none, so only the numbers go back.
      return runTrainingTool(name, input, data, session.user).result;
    }
  }
}

/**
 * The blocks under the run's answer: a day it showed and, when it changed what was eaten today,
 * what is left of the targets ("Fehlt noch").
 */
export function blocksOf(session: DotSession): Block[] {
  const blocks: Block[] = session.shown ? [session.shown] : [];
  const { today } = session.user;
  const targets = targetsOf(session);
  const addedToday = session.added.filter((e) => e.date === today);
  if (targets && (addedToday.length || session.todayChanged)) {
    const fresh = new Set(addedToday.map((e) => e.id));
    const before = (session.days.get(today) ?? []).filter((e) => !fresh.has(e.id));
    blocks.push({
      type: 'remaining',
      targets,
      before: totalsOf(before),
      added: totalsOf(addedToday),
    });
  }
  return blocks;
}

/** What the run changed, as save_dot_reply takes it. */
export function changesOf(session: DotSession) {
  const targets = session.newTargets;
  return {
    p_events: session.events.map((meta) => ({ id: session.newId(), meta })),
    p_food_add: session.added.map((e) => ({
      id: e.id,
      date: e.date,
      time: e.time,
      name: e.name,
      amount: e.amount,
      kcal: e.kcal,
      protein_g: e.protein,
      carbs_g: e.carbs,
      fat_g: e.fat,
    })),
    p_food_remove: session.removed,
    p_targets: targets
      ? {
          date: session.user.today,
          kcal: targets.kcal,
          protein_g: targets.protein,
          carbs_g: targets.carbs,
          fat_g: targets.fat,
        }
      : null,
    p_purpose: session.newPurpose,
    p_routines: session.routineOps.map((op) =>
      op.op === 'delete'
        ? { op: 'delete', id: op.id }
        : {
            op: op.op,
            id: op.routine.id,
            title: op.routine.title,
            instruction: op.routine.instruction,
            time: op.routine.time,
            weekdays: op.routine.weekdays,
            time_zone: op.routine.timeZone,
            next_run_at: op.routine.nextRunAt,
          },
    ),
  };
}
