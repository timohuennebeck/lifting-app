import { DrizzleAppSchema } from '@powersync/drizzle-driver';
import { relations } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Client-side mirror of supabase/migrations and the single source of truth for the local
// schema: the PowerSync schema below is generated from these tables. JSON columns are
// stored as text (see `parseJson`). `notNull` marks columns the server requires and every
// local insert writes; the rest can be null locally, e.g. until server defaults sync back.
// Index names are scoped per table by PowerSync.

export const profiles = sqliteTable('profiles', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  first_name: text(),
  sex: text(),
  // Postgres date, synced as an ISO date (YYYY-MM-DD).
  birth_date: text(),
  unit_preference: text(),
  height_cm: integer(),
  experience: text(),
  goal: text(),
  focus: text(),
  equipment: text(),
  // JSON list of equipment ids, used with equipment = 'home'.
  home_equipment: text(),
  session_minutes: integer(),
  // The split the last plan from the answers was made with (see Split).
  split: text(),
  active_plan_id: text(),
  language: text(),
  // Path in the private "avatars" bucket; null shows the initials.
  avatar_path: text(),
  // "About you" on the profile, up to 150 characters.
  bio: text(),
  // JSON lists of the plates the user's gym has, per unit; null while every plate is on.
  plates_kg: text(),
  plates_lb: text(),
  // When the user agreed to their data going to OpenAI for the coach (at sign-up).
  coach_consent_at: text(),
  // The day's targets a coach set from the user's answers; null until then.
  kcal_target: integer(),
  protein_target_g: integer(),
  carbs_target_g: integer(),
  fat_target_g: integer(),
  // The coach the Action button opens.
  default_coach_id: text(),
  onboarded_at: text(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

// A plan's routines come in order (`position`); `sessions_per_week` of its workouts make a plan
// week. With `block_weeks` (deload included) the plan runs in blocks from its first week (see
// `blockWeekOf`).
export const plans = sqliteTable(
  'plans',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    name: text().notNull(),
    position: integer().notNull(),
    sessions_per_week: integer().notNull(),
    block_weeks: integer(),
    created_at: text().notNull(),
  },
  (t) => [index('user').on(t.user_id)],
);

// Saved workouts: in a plan, or in the user's library without one.
export const routines = sqliteTable(
  'routines',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    plan_id: text(),
    name: text().notNull(),
    position: integer().notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (t) => [index('plan').on(t.plan_id)],
);

export const routineExercises = sqliteTable(
  'routine_exercises',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    routine_id: text().notNull(),
    exercise_id: text().notNull(),
    position: integer().notNull(),
    rest_seconds: integer(),
    // Exercises sharing it form a superset, kept next to each other; null stands alone.
    superset_id: text(),
    // The superset's rest after each round, the same on all its exercises; null: its last one's.
    superset_rest_seconds: integer(),
  },
  (t) => [index('routine').on(t.routine_id)],
);

export const routineSets = sqliteTable(
  'routine_sets',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    routine_exercise_id: text().notNull(),
    position: integer().notNull(),
    // Reps, or seconds for timed exercises.
    // Both optional: a target can be a range, only a minimum or maximum, or none.
    target_min: integer(),
    target_max: integer(),
    // Reps in reserve in the first week of a block.
    rir: integer(),
  },
  (t) => [index('exercise').on(t.routine_exercise_id)],
);

// Workouts done or running. One started from a plan's routine records the plan and the plan
// week it counts for.
export const workoutEntries = sqliteTable(
  'workout_entries',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    routine_id: text(),
    plan_id: text(),
    plan_week: integer(),
    name: text().notNull(),
    started_at: text().notNull(),
    finished_at: text(),
    created_at: text().notNull(),
  },
  (t) => [index('started').on(t.started_at), index('plan').on(t.plan_id)],
);

export const workoutEntriesExercises = sqliteTable(
  'workout_entries_exercises',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    workout_entries_id: text().notNull(),
    exercise_id: text().notNull(),
    position: integer().notNull(),
    rest_seconds: integer(),
    // As in routine_exercises: exercises sharing it are done as a superset, resting this after
    // each round.
    superset_id: text(),
    superset_rest_seconds: integer(),
  },
  (t) => [index('workout').on(t.workout_entries_id), index('exercise').on(t.exercise_id)],
);

export const workoutEntriesSets = sqliteTable(
  'workout_entries_sets',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    workout_entries_exercise_id: text().notNull(),
    position: integer().notNull(),
    // The targets of the plan week the workout counts for.
    target_min: integer(),
    target_max: integer(),
    target_rir: integer(),
    weight_kg: real(),
    reps: integer(),
    // Timed exercises (planks) log seconds instead of reps.
    seconds: integer(),
    // Reps in reserve the set had (0–5, 5 meaning 5+), when entered; target_rir is the plan's.
    rir: integer(),
    // What the live workout suggested when the set was logged; null without a suggestion.
    suggested_weight_kg: real(),
    suggested_reps: integer(),
    suggested_seconds: integer(),
    completed_at: text(),
    // Postgres boolean, synced as 0/1.
    is_pr: integer({ mode: 'boolean' }).notNull(),
  },
  (t) => [index('exercise').on(t.workout_entries_exercise_id)],
);

export const progressChecks = sqliteTable('progress_checks', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  score: integer().notNull(),
  group_scores: text().notNull(),
  metrics: text().notNull(),
  created_at: text().notNull(),
});

export const progressCheckPhotos = sqliteTable(
  'progress_check_photos',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    check_id: text().notNull(),
    pose: text().notNull(),
    storage_path: text().notNull(),
    created_at: text().notNull(),
  },
  (t) => [index('check').on(t.check_id)],
);

export const tickets = sqliteTable(
  'tickets',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    // Assigned by the server; null until it synced back.
    number: integer(),
    kind: text().notNull(),
    status: text().notNull(),
    priority: integer(),
    subject: text().notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    closed_at: text(),
    // Where it was sent from, for the support desk; null when the device doesn't report it.
    platform: text(),
    os_version: text(),
    device_model: text(),
    app_version: text(),
  },
  (t) => [index('updated').on(t.updated_at)],
);

export const ticketMessages = sqliteTable(
  'ticket_messages',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    ticket_id: text().notNull(),
    author: text().notNull(),
    content: text().notNull(),
    attachments: text().notNull(),
    created_at: text().notNull(),
  },
  (t) => [index('ticket').on(t.ticket_id, t.created_at)],
);

// Messages in other languages, made by the server (never written here): a team reply in the app
// language, also again after a language switch.
export const ticketMessageTranslations = sqliteTable(
  'ticket_message_translations',
  {
    id: text().primaryKey(),
    message_id: text().notNull(),
    user_id: text().notNull(),
    language: text().notNull(),
    content: text().notNull(),
    created_at: text().notNull(),
  },
  (t) => [index('message_language').on(t.message_id, t.language)],
);

export const ticketEvents = sqliteTable(
  'ticket_events',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    ticket_id: text().notNull(),
    kind: text().notNull(),
    // Set for 'status' events; null for 'reopened'.
    status: text(),
    note: text(),
    created_at: text().notNull(),
  },
  (t) => [index('ticket').on(t.ticket_id, t.created_at)],
);

// The documents themselves are read through the Supabase API, since onboarding runs logged out.
export const legalAcceptances = sqliteTable('legal_acceptances', {
  id: text().primaryKey(),
  // profiles.id, which is the auth user id.
  profile_id: text().notNull(),
  document_id: text().notNull(),
  // Set by the server on insert.
  accepted_at: text(),
  app_version: text(),
  platform: text(),
});

// Exercises the user added; routine and workout exercise_ids point at them like at the catalog.
export const customExercises = sqliteTable('custom_exercises', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  name: text().notNull(),
  // JSON lists of muscle ids, as tapped in the form.
  primary_muscles: text().notNull(),
  secondary_muscles: text().notNull(),
  // JSON list of measures, e.g. ["weight","reps"].
  measures: text().notNull(),
  rest_seconds: integer().notNull(),
  archived_at: text(),
  created_at: text().notNull(),
});

// Body weight, one entry per calendar day; the id comes from user and date (`weightEntryId`).
export const weightEntries = sqliteTable(
  'weight_entries',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    // Postgres date (YYYY-MM-DD): the user's calendar day, no time zone.
    date: text().notNull(),
    weight_kg: real().notNull(),
    created_at: text().notNull(),
  },
  (t) => [index('date').on(t.date)],
);

// How the user loads an exercise's bar; the id comes from user and exercise (`exerciseSettingId`).
export const exerciseSettings = sqliteTable('exercise_settings', {
  id: text().primaryKey(),
  user_id: text().notNull(),
  exercise_id: text().notNull(),
  bar_kg: real().notNull(),
  // Postgres boolean, synced as 0/1.
  no_bar: integer({ mode: 'boolean' }).notNull(),
  updated_at: text().notNull(),
});

// The AI coach's chats and their questions and answers. Only the coach-chat Edge Function writes
// them; the app reads them and deletes chats (with their messages).
export const coachChats = sqliteTable(
  'coach_chats',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    created_at: text().notNull(),
    // The last answer's time: the chat list's order and grouping.
    updated_at: text().notNull(),
  },
  (t) => [index('updated').on(t.updated_at)],
);

export const coachMessages = sqliteTable(
  'coach_messages',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    chat_id: text().notNull(),
    // 'user' (a question) or 'coach' (an answer, with **bold** parts).
    role: text().notNull(),
    content: text().notNull(),
    // JSON: the chart under an answer (Chart in supabase/functions/_shared/coach/tools.ts).
    chart: text(),
    created_at: text().notNull(),
  },
  (t) => [index('chat').on(t.chat_id, t.created_at)],
);

// The coaches the user made in the Coach tab (README, "Coaches"). The app writes them; their
// messages and routines only the coaches-chat and coaches-tick Edge Functions.
export const coaches = sqliteTable(
  'coaches',
  {
    id: text().primaryKey(),
    user_id: text().notNull(),
    name: text().notNull(),
    // 'squircle' or 'flower', and one of COACH_COLORS (features/coaches/lib/looks.ts).
    shape: text().notNull(),
    color: text().notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (t) => [index('created').on(t.created_at)],
);

export const coachThreadMessages = sqliteTable(
  'coach_thread_messages',
  {
    id: text().primaryKey(),
    coach_id: text().notNull(),
    user_id: text().notNull(),
    // 'user', or 'coach' (an answer with **bold** parts).
    role: text().notNull(),
    // 'message', or 'event': a line such as "Routine angelegt", its data in meta.
    kind: text().notNull(),
    // Why the coach wrote: 'chat', 'intro', 'routine' or 'checkin'.
    origin: text().notNull(),
    content: text().notNull(),
    // JSON list of photo paths in the coach-photos bucket.
    attachments: text(),
    // JSON: the blocks under an answer, or an event's data (features/coaches/lib/blocks.ts).
    meta: text(),
    created_at: text().notNull(),
  },
  (t) => [index('coach').on(t.coach_id, t.created_at)],
);

// A message a coach sends at a set time. Of these the app only changes `enabled`.
export const coachRoutines = sqliteTable(
  'coach_routines',
  {
    id: text().primaryKey(),
    coach_id: text().notNull(),
    user_id: text().notNull(),
    title: text().notNull(),
    instruction: text().notNull(),
    // "20:00" in `time_zone`; `weekdays` as ISO digits ("135"), null: every day.
    time: text().notNull(),
    weekdays: text(),
    time_zone: text().notNull(),
    // Postgres boolean, synced as 0/1.
    enabled: integer({ mode: 'boolean' }).notNull(),
    next_run_at: text().notNull(),
    last_run_at: text(),
    created_at: text().notNull(),
  },
  (t) => [index('coach').on(t.coach_id, t.created_at)],
);

// Relations power nested reads such as `drizzle.query.routines.findMany({ with: … })`; Drizzle
// finds them through `drizzleSchema`. Each `many` needs the `one` pointing back.
const routinesRelations = relations(routines, ({ many }) => ({
  exercises: many(routineExercises),
}));

const routineExercisesRelations = relations(routineExercises, ({ one, many }) => ({
  routine: one(routines, { fields: [routineExercises.routine_id], references: [routines.id] }),
  sets: many(routineSets),
}));

const routineSetsRelations = relations(routineSets, ({ one }) => ({
  exercise: one(routineExercises, {
    fields: [routineSets.routine_exercise_id],
    references: [routineExercises.id],
  }),
}));

const workoutEntriesRelations = relations(workoutEntries, ({ many }) => ({
  exercises: many(workoutEntriesExercises),
}));

const workoutEntriesExercisesRelations = relations(workoutEntriesExercises, ({ one, many }) => ({
  workout: one(workoutEntries, {
    fields: [workoutEntriesExercises.workout_entries_id],
    references: [workoutEntries.id],
  }),
  sets: many(workoutEntriesSets),
}));

const workoutEntriesSetsRelations = relations(workoutEntriesSets, ({ one }) => ({
  exercise: one(workoutEntriesExercises, {
    fields: [workoutEntriesSets.workout_entries_exercise_id],
    references: [workoutEntriesExercises.id],
  }),
}));

export const drizzleSchema = {
  profiles,
  plans,
  routines,
  routineExercises,
  routineSets,
  workoutEntries,
  workoutEntriesExercises,
  workoutEntriesSets,
  progressChecks,
  progressCheckPhotos,
  tickets,
  ticketMessages,
  ticketMessageTranslations,
  ticketEvents,
  legalAcceptances,
  customExercises,
  weightEntries,
  exerciseSettings,
  coachChats,
  coachMessages,
  coaches,
  coachThreadMessages,
  coachRoutines,
  routinesRelations,
  routineExercisesRelations,
  routineSetsRelations,
  workoutEntriesRelations,
  workoutEntriesExercisesRelations,
  workoutEntriesSetsRelations,
};

export const AppSchema = new DrizzleAppSchema(drizzleSchema);

export type ProfileRecord = typeof profiles.$inferSelect;
export type ProgressCheckRecord = typeof progressChecks.$inferSelect;
export type CustomExerciseRecord = typeof customExercises.$inferSelect;
export type WeightEntryRecord = typeof weightEntries.$inferSelect;
export type ExerciseSettingRecord = typeof exerciseSettings.$inferSelect;
export type TicketRecord = typeof tickets.$inferSelect;
export type TicketEventRecord = typeof ticketEvents.$inferSelect;
