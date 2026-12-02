// One run of a dot against the database: reads what the dot needs, lets the model write
// (dots/chat.ts) and saves the message with everything its tools changed in one go
// (save_dot_reply). dots-chat runs it for a user's message and a dot's first
// message, dots-tick for routines and check-ins.
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';

import { ageFrom } from '../account.ts';
import type { CoachUsage } from '../coach/chat.ts';
import { type CoachData, type CoachUser, dayIn } from '../coach/data.ts';
import {
  coachCatalog,
  coachData,
  coachProfile,
  coachRoutines,
  type HistoryRow,
  type PlanWorkoutRow,
  type ProfileRow,
  type RoutineRow,
} from '../coach/load.ts';
import { contextText as trainingText } from '../coach/prompt.ts';
import { admin } from '../common.ts';
import { DOT_ANSWER_MAX } from '../limits.ts';
import type { ModelChoice } from '../models.ts';
import type { AppLanguage } from '../plan-events.ts';
import { isAppLanguage } from '../plan-events.ts';
import { loadCatalog, loadEquipment } from '../plans.ts';
import { BUILTIN_DOT_NAME } from './builtin.ts';
import { type DotStreamEvent, runDot } from './chat.ts';
import { type FoodRow, type Macros, toEntries } from './nutrition.ts';
import { type DotContext, contextText } from './prompt.ts';
import { isTimeZone, localParts } from './schedule.ts';
import { blocksOf, type DotSession, type RoutineState } from './tools.ts';

export const PHOTO_BUCKET = 'dot-photos';
/** Earlier messages of the chat the model reads back. */
const HISTORY_MESSAGES = 12;
/** Enough of the plan's latest finished workouts to hold its latest week (as coach-chat). */
const PLAN_WORKOUTS = 50;
const RECENT_DAYS = 14;

export type RunKind = 'chat' | 'intro' | 'routine' | 'checkin';

export interface DotTurn {
  kind: RunKind;
  runId: string;
  userId: string;
  dotId: string;
  /** The ids the saved messages get; the app learns them before the answer. */
  questionId: string | null;
  answerId: string;
  /** From the app, with a message or a first message; null: as saved or in the profile. */
  timeZone: string | null;
  language: AppLanguage | null;
  /** chat: what the user wrote and the photos that came with it (bucket paths). */
  message?: { text: string; attachments: string[] };
  /** routine: the one that is due. */
  routine?: { title: string; instruction: string };
  model: ModelChoice;
  timeoutMs: number;
  signal?: AbortSignal;
  onEvent?: (event: DotStreamEvent) => void;
}

export type DotTurnResult =
  | { ok: true; answer: string; dotName: string; language: AppLanguage }
  | {
      ok: false;
      error: 'dot_not_found' | 'failed' | 'refused';
      /** Whether a request reached OpenAI's model (it may have billed it). */
      billed: boolean;
    };

interface DotProfileRow extends ProfileRow {
  first_name: string | null;
  sex: string | null;
  height_cm: number | null;
  language: string | null;
}

const PROFILE_COLUMNS =
  'first_name, sex, birth_date, height_cm, unit_preference, goal, experience, focus, equipment, ' +
  'home_equipment, active_plan_id, coach_consent_at, language';

interface RoutineDbRow {
  id: string;
  title: string;
  instruction: string;
  time: string;
  weekdays: string | null;
  time_zone: string;
  enabled: boolean;
  next_run_at: string;
}

interface TargetRow {
  date: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

interface MessageRow {
  role: 'user' | 'dot';
  content: string;
  attachments: string[] | null;
}

const usageColumns = (usage: CoachUsage, ms: number, model: string) => ({
  model,
  fast: usage.fast > 0,
  input: usage.input,
  cached: usage.cached,
  output: usage.output,
  ms,
});

/** Ends a run that didn't save a message; its slot stays used (OpenAI may have billed it). */
export async function finishRun(runId: string, status: 'failed' | 'refused') {
  await admin.from('dot_runs').update({ status }).eq('id', runId);
}

/** Gives the slot back: nothing reached OpenAI's model. */
export const giveBack = (runId: string) => admin.from('dot_runs').delete().eq('id', runId);

async function loadDay(userId: string, date: string) {
  const { data, error } = await admin
    .from('food_entries')
    .select('id, date, time, name, amount, kcal, protein_g, carbs_g, fat_g')
    .eq('user_id', userId)
    .eq('date', date);
  if (error) throw error;
  return toEntries((data ?? []) as FoodRow[]);
}

/** The user's training as Kai reads it (coach-chat), for the training tools. */
async function loadTraining(
  userId: string,
  profile: DotProfileRow,
  user: CoachUser,
): Promise<{ data: CoachData; overview: string }> {
  const planId = profile.active_plan_id;
  const [history, plan, catalog, equipment, routines, planWorkouts] = await Promise.all([
    admin.rpc('coach_history', { p_user_id: userId }),
    planId
      ? admin.from('plans').select('name, sessions_per_week').eq('id', planId).maybeSingle()
      : Promise.resolve({ data: null }),
    loadCatalog(),
    loadEquipment(),
    admin
      .from('routines')
      .select(
        'id, name, plan_id, position, routine_exercises(exercise_id, position, rest_seconds, ' +
          'routine_sets(position, target_min, target_max, rir))',
      )
      .eq('user_id', userId),
    planId
      ? admin
          .from('workout_entries')
          .select('routine_id, plan_week')
          .eq('plan_id', planId)
          .not('finished_at', 'is', null)
          .order('plan_week', { ascending: false, nullsFirst: false })
          .limit(PLAN_WORKOUTS)
      : Promise.resolve({ data: [] as PlanWorkoutRow[], error: null }),
  ]);
  const failure = history.error ?? routines.error ?? planWorkouts.error;
  if (failure) throw failure;
  const data = coachData(
    history.data as HistoryRow,
    user.language,
    user.timeZone,
    coachCatalog(catalog, equipment, profile, user.language),
    coachRoutines(
      (routines.data ?? []) as unknown as RoutineRow[],
      planId && plan.data ? { id: planId, sessionsPerWeek: plan.data.sessions_per_week } : null,
      (planWorkouts.data ?? []) as PlanWorkoutRow[],
    ),
  );
  return { data, overview: trainingText(user, coachProfile(profile, plan.data), data) };
}

/** A photo from the bucket as a data URL for the model. */
async function photoUrl(path: string) {
  const { data, error } = await admin.storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) throw error ?? new Error(`Photo ${path} is missing`);
  return `data:image/jpeg;base64,${encodeBase64(new Uint8Array(await data.arrayBuffer()))}`;
}

const photosNote = (count: number) => (count ? `[${count} photo${count > 1 ? 's' : ''}]` : '');

/** What the app tells the model to write when the dot writes by itself. */
function appNote(turn: DotTurn, silentDays: number) {
  if (turn.kind === 'intro') return '[App: The user just made you. Write your first message.]';
  if (turn.kind === 'routine') {
    return `[App: Your routine "${turn.routine!.title}" is due. What to write: ${turn.routine!.instruction}]`;
  }
  return `[App: The user has not written to you for ${silentDays} day${silentDays === 1 ? '' : 's'}. Write a check-in.]`;
}

export async function runDotTurn(turn: DotTurn): Promise<DotTurnResult> {
  const { userId, dotId } = turn;
  const now = new Date();
  const [targetRows, dot, state, profileRow, weight, routineRows, recent, workouts] =
    await Promise.all([
      admin
        .from('macro_targets')
        .select('date, kcal, protein_g, carbs_g, fat_g')
        .eq('user_id', userId)
        .order('date')
        .order('created_at'),
      admin
        .from('dots')
        .select('id, name, builtin, created_at')
        .eq('id', dotId)
        .eq('user_id', userId)
        .maybeSingle(),
      admin
        .from('dot_state')
        .select('purpose, time_zone, last_user_message_at')
        .eq('dot_id', dotId)
        .maybeSingle(),
      admin.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle<DotProfileRow>(),
      admin
        .from('weight_entries')
        .select('date, weight_kg')
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .limit(1),
      admin
        .from('dot_routines')
        .select('id, title, instruction, time, weekdays, time_zone, enabled, next_run_at')
        .eq('dot_id', dotId)
        .order('created_at'),
      admin
        .from('dot_messages')
        .select('role, content, attachments')
        .eq('dot_id', dotId)
        .eq('kind', 'message')
        .order('created_at', { ascending: false })
        .limit(HISTORY_MESSAGES),
      admin
        .from('workout_entries')
        .select('name, started_at')
        .eq('user_id', userId)
        .not('finished_at', 'is', null)
        .gte('started_at', new Date(now.getTime() - RECENT_DAYS * 86_400_000).toISOString())
        .order('started_at'),
    ]);
  if (!dot.data) return { ok: false, error: 'dot_not_found', billed: false };
  const profile = profileRow.data;
  const failure =
    routineRows.error ?? recent.error ?? workouts.error ?? weight.error ?? targetRows.error;
  if (!profile || failure) {
    console.error('Reading the dot data failed', failure ?? 'no profile');
    return { ok: false, error: 'failed', billed: false };
  }

  const saved = state.data?.time_zone;
  const timeZone = isTimeZone(turn.timeZone) ? turn.timeZone : isTimeZone(saved) ? saved : 'UTC';
  const language: AppLanguage =
    turn.language ?? (isAppLanguage(profile.language) ? profile.language : 'en');
  // The built-in dot goes by "Kalorien" in the user's language until they name it.
  const dotName: string = dot.data.name ?? BUILTIN_DOT_NAME[language];
  const local = localParts(now, timeZone);
  const user = {
    today: local.day,
    nowTime: local.time,
    timeZone,
    units: profile.unit_preference,
    language,
  };

  // Oldest first: the last is what applies now.
  const targetHistory = ((targetRows.data ?? []) as TargetRow[]).map((row) => ({
    date: row.date,
    targets: { kcal: row.kcal, protein: row.protein_g, carbs: row.carbs_g, fat: row.fat_g },
  }));
  let training: Promise<{ data: CoachData; overview: string }> | null = null;
  const session: DotSession = {
    user,
    now,
    dot: { id: dotId, name: dotName },
    purpose: state.data?.purpose ?? null,
    targets: targetHistory.at(-1)?.targets ?? null,
    targetHistory,
    routines: ((routineRows.data ?? []) as RoutineDbRow[]).map((r): RoutineState => ({
      id: r.id,
      title: r.title,
      instruction: r.instruction,
      time: r.time,
      weekdays: r.weekdays,
      timeZone: r.time_zone,
      enabled: r.enabled,
      nextRunAt: r.next_run_at,
    })),
    days: new Map(),
    loadDay: (date) => loadDay(userId, date),
    loadTraining: () => (training ??= loadTraining(userId, profile, user)),
    newId: () => crypto.randomUUID(),
    added: [],
    removed: [],
    todayChanged: false,
    newTargets: null,
    newPurpose: null,
    routineOps: [],
    events: [],
    shown: null,
  };

  const planId = profile.active_plan_id;
  const [today, plan] = await Promise.all([
    loadDay(userId, user.today),
    planId
      ? admin.from('plans').select('name, sessions_per_week').eq('id', planId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  session.days.set(user.today, today);

  const history = ((recent.data ?? []) as MessageRow[]).reverse();
  const latestWeight = weight.data?.[0];
  const context: DotContext = {
    firstName: profile.first_name,
    sex: profile.sex,
    age: profile.birth_date ? ageFrom(profile.birth_date, now) : null,
    heightCm: profile.height_cm,
    weight: latestWeight ? { kg: Number(latestWeight.weight_kg), date: latestWeight.date } : null,
    goal: profile.goal,
    experience: profile.experience,
    plan: plan.data ? { name: plan.data.name, sessionsPerWeek: plan.data.sessions_per_week } : null,
    workouts: (workouts.data ?? []).map((w) => ({
      day: dayIn(w.started_at, timeZone),
      name: w.name,
    })),
    knowsUser: history.some((m) => m.role === 'user'),
  };

  const input: unknown[] = history.map((m) => ({
    role: m.role === 'dot' ? 'assistant' : 'user',
    content: [m.content, m.role === 'user' ? photosNote(m.attachments?.length ?? 0) : '']
      .filter(Boolean)
      .join(' '),
  }));
  if (turn.kind === 'chat') {
    const { text, attachments } = turn.message!;
    let photos: string[];
    try {
      photos = await Promise.all(attachments.map(photoUrl));
    } catch (error) {
      console.error('Reading a photo failed', error);
      return { ok: false, error: 'failed', billed: false };
    }
    input.push({
      role: 'user',
      content: [
        ...(text ? [{ type: 'input_text', text }] : []),
        ...photos.map((image_url) => ({ type: 'input_image', image_url })),
      ],
    });
  } else {
    const since = state.data?.last_user_message_at ?? dot.data.created_at;
    const silentDays = Math.max(1, Math.floor((now.getTime() - Date.parse(since)) / 86_400_000));
    input.push({ role: 'user', content: appNote(turn, silentDays) });
  }

  const started = performance.now();
  const reply = await runDot({
    session,
    context: contextText(session, context),
    input,
    model: turn.model.name,
    effort: turn.model.reasoningEffort === 'none' ? null : turn.model.reasoningEffort,
    fast: turn.model.fast,
    // A check-in only writes; the context holds what it needs.
    tools: turn.kind !== 'checkin',
    timeoutMs: turn.timeoutMs,
    signal: turn.signal,
    onEvent: turn.onEvent,
  });
  const ms = Math.round(performance.now() - started);
  const { usage } = reply;
  console.log(
    `dots ${turn.kind}: ${usage.requests} requests (${usage.fast} fast), ${usage.input} in ` +
      `(${usage.cached} cached), ${usage.output} out, ${ms} ms`,
  );
  if ('error' in reply) {
    console.error('The dot did not write', reply.error, reply.detail ?? '');
    return {
      ok: false,
      error: reply.error === 'refused' ? 'refused' : 'failed',
      billed: usage.requests > 0,
    };
  }
  // Stopped after the model was done: nothing is saved, as the app has put the message back.
  if (turn.signal?.aborted) return { ok: false, error: 'failed', billed: true };

  const blocks = blocksOf(session);
  const routineItems = session.routineOps.map((op) =>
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
  );
  const { error } = await admin.rpc('save_dot_reply', {
    p_run_id: turn.runId,
    p_user_id: userId,
    p_dot_id: dotId,
    p_question:
      turn.kind === 'chat'
        ? {
            id: turn.questionId,
            content: turn.message!.text,
            attachments: turn.message!.attachments,
            created_at: now.toISOString(),
          }
        : null,
    p_answer: {
      id: turn.answerId,
      content: reply.answer.slice(0, DOT_ANSWER_MAX),
      origin: turn.kind,
      meta: blocks.length ? { blocks } : null,
    },
    p_events: session.events.map((meta) => ({ id: crypto.randomUUID(), meta })),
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
    p_targets: session.newTargets
      ? {
          date: user.today,
          kcal: session.newTargets.kcal,
          protein_g: session.newTargets.protein,
          carbs_g: session.newTargets.carbs,
          fat_g: session.newTargets.fat,
        }
      : null,
    p_purpose: session.newPurpose,
    p_routines: routineItems,
    // Only the app knows the phone's time zone.
    p_time_zone: isTimeZone(turn.timeZone) ? turn.timeZone : null,
    p_calls: reply.calls,
    p_usage: usageColumns(usage, ms, turn.model.name),
  });
  if (error) {
    console.error('Saving the dot message failed', error);
    return { ok: false, error: 'failed', billed: true };
  }
  return { ok: true, answer: reply.answer, dotName, language };
}
