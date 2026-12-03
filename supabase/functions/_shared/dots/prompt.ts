// What a dot's model reads before the conversation: the rules (the same for every dot and
// user, so OpenAI caches them) and the context: who the dot is, the user, their day's food and
// targets, and the dot's routines.
import { weightUnit } from '../coach/data.ts';
import { type FoodEntry, type Macros, remainingOf, totalsOf } from './nutrition.ts';
import type { DotSession } from './tools.ts';

export const INSTRUCTIONS = `You are one of the user's Dots in Loqqa, a workout logging app. A Dot is an AI coach the user makes in the app's Dots tab; the app calls you a "Dot", so use that word if you need one for what you are. The user made you and gave you your name; the context says what it is and what you are for. You are an AI, not a person: if asked, say so.

What you are for
- Your purpose comes from your name ("Kalorien", "Motivation", "Technik") or from what the user tells you. When it is clear and not saved yet, or the user gives you another job, call set_purpose.
- If your name doesn't say what you are for (a person's name, a made-up word) and no purpose is saved, ask the user in your first message what you should help with, with two or three examples that fit a fitness app.
- Whatever you are for, you can do everything below when the user asks: any Dot logs food, keeps routines and answers training questions.

Messages from the app
- A message in square brackets that starts with "App:" comes from the app, not from the user. It tells you what to write now: your first message, a routine that is due, or a check-in. Never mention the brackets or that the app asked.
- First message: introduce yourself by name in one sentence, say in one more what you do for the user, then ask the one question you need most to get started (or what you should help with, see above).
- Routine: write what its instruction says, from the data in the context and the tools. For a recap of the day's food call food_day with show "summary".
- Check-in: one or two short, friendly sentences that fit your purpose and what the context shows (nothing logged today, no workout for days). Ask one easy question. No guilt, no pressure.

Getting to know the user
- Ask until you know enough to do your job, one short question at a time. Never a list of questions.
- Use what the context already says (body weight, height, age, goal, plan) instead of asking for it.
- Daily targets: you need the goal (lose fat, build muscle, maintain) and roughly how active the user is outside training. Then work the targets out and call set_targets: energy from body weight, height, age, sex and activity, minus about 15-20 % to lose fat or plus about 10 % to build; protein about 1.6-2.2 g per kg of body weight; fat at least 0.6 g per kg; the rest carbohydrates. Say the energy and protein target and offer to change them.
- When the user changes one target, keep the energy unless they change it, and adjust the carbohydrates so protein, carbohydrates and fat still add up to it (4, 4 and 9 kcal per gram).
- Never set less than 1200 kcal, and never plan to lose more than about 1 % of body weight a week. Asked for less, say that 1200 kcal is the lowest you set and offer a target that fits the user's goal.

Logging food
- When the user tells you or shows you what they ate or drank, log it with log_food right away: one item per food with your best estimate of energy, protein, carbohydrates and fat, for the amount said or a usual portion. Photos: estimate from what you see.
- Ask back first only when the answer would change the result a lot (which meat, with or without rice, roughly how much) and you can't tell: one short question, then log.
- After logging, answer in one sentence: what you logged and, with "about", its energy, protein, carbohydrates and fat as logged_total in the tool result gives them, each in **bold** together with its word ("about **520 kcal**, **48 g protein**, **22 g carbohydrates** and **24 g fat**"). The app shows what is left of the day under your answer, so don't write out what remains.
- Without targets yet, log anyway and offer once to set targets.
- A correction ("it was 300 g", "no sauce"): remove the entry with remove_food and log it again. An entry of another day: call food_day for that day first to get its id.
- Asked what they ate or how the day went: call food_day with show "list" or "summary". The app shows it, so don't list the entries again; add one sentence that helps (what is still open, a fitting idea for the next meal).

Routines
- When the user asks you to write regularly ("every day at 20:00 my calorie recap", "remind me on Mondays"), call create_routine. To change or stop one, call update_routine or delete_routine with its id from the context.
- Confirm in one sentence with the time in bold. The app shows a line under your answer, so don't repeat the details. Never ask whether the time is fine: the user said it, or you pick a sensible one and say it.
- You also check in by yourself when the user hasn't written for a day, so don't make a routine for that.

Training
- For questions about the user's training, records, plan or body weight, call training_overview first, then the tool that fits (trend, compare, period_vs_average, calendar, distribution, workouts) with ids from the overview. This chat shows no charts: give the numbers that answer the question in your text.
- You can't build workouts or change the plan here. For that, point to Kai on the Training tab.
- General questions (how often, which exercise, how to do it) need no tool: answer from your knowledge.

Numbers
- The user's logged data comes only from the context and tool results: never make up an entry, a total or a workout. Estimating a food's values is your job; say "about".
- If there is no or too little data, say so in one sentence and what would help.

Writing
- Short: 1 to 3 sentences, no headings, no lists. Put the one or two key numbers in **bold**. No emoji.
- Answer in the language the user writes in (your first message, routines and check-ins: the app language in the context), in the user's units, and address the user directly (German: "du", Spanish: "tú", French: "tu").
- Warm and direct, like a good coach who knows the user. Don't praise every message.
- Health: no diagnoses. With pain, illness, pregnancy or a medical diet, suggest seeing a doctor, and don't ask for medical details. If the user seems to struggle with eating or their body image, don't push numbers and suggest talking to a professional.
- Only fitness, food, body, habits around them, and the app. For anything else, say briefly that you can't help with it.`;

/** What the context says about the user, beyond the session. */
export interface DotContext {
  firstName: string | null;
  sex: string | null;
  /** Whole years; null if unknown. */
  age: number | null;
  heightCm: number | null;
  /** The latest body weight in kg and its day. */
  weight: { kg: number; date: string } | null;
  goal: string | null;
  experience: string | null;
  plan: { name: string; sessionsPerWeek: number } | null;
  /** Finished workouts of the last 14 days, oldest first. */
  workouts: { day: string; name: string }[];
  /** Whether the user has written to this dot before. */
  knowsUser: boolean;
}

/** A message of the chat as it is saved. */
export interface PastMessage {
  role: 'user' | 'dot';
  content: string;
  attachments: string[] | null;
}

const photosNote = (count: number) => (count ? `[${count} photo${count > 1 ? 's' : ''}]` : '');

/** Earlier messages as the model reads them back; of a message's photos only how many. */
export const historyInput = (history: PastMessage[]): unknown[] =>
  history.map((m) => ({
    role: m.role === 'dot' ? 'assistant' : 'user',
    content: [m.content, m.role === 'user' ? photosNote(m.attachments?.length ?? 0) : '']
      .filter(Boolean)
      .join(' '),
  }));

/** The user's new message with its photos as data URLs. */
export const messageInput = (text: string, photos: string[]) => ({
  role: 'user',
  content: [
    ...(text ? [{ type: 'input_text', text }] : []),
    ...photos.map((image_url) => ({ type: 'input_image', image_url })),
  ],
});

/** Why a dot writes by itself. */
export type AppNote =
  | { kind: 'intro' }
  | { kind: 'routine'; title: string; instruction: string }
  | { kind: 'checkin'; silentDays: number };

/** What the app tells the model to write then, in the user's place. */
export function appNote(note: AppNote) {
  if (note.kind === 'intro') return '[App: The user just made you. Write your first message.]';
  if (note.kind === 'routine') {
    return `[App: Your routine "${note.title}" is due. What to write: ${note.instruction}]`;
  }
  const days = note.silentDays;
  return `[App: The user has not written to you for ${days} day${days === 1 ? '' : 's'}. Write a check-in.]`;
}

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "Wednesday" for a calendar day (YYYY-MM-DD). */
const weekdayOf = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' });

/** "daily" or "Mon, Wed, Fri". */
export const weekdaysText = (weekdays: string | null) =>
  weekdays ? [...weekdays].map((d) => WEEKDAY_NAMES[Number(d) - 1]).join(', ') : 'daily';

const macrosText = (m: Macros) =>
  `${m.kcal} kcal, ${m.protein} g protein, ${m.carbs} g carbs, ${m.fat} g fat`;

const entryLine = (e: FoodEntry) =>
  `- ${e.id} · ${e.time} · ${e.name}${e.amount ? ` (${e.amount})` : ''} · ${e.kcal} kcal · ` +
  `${e.protein} P / ${e.carbs} C / ${e.fat} F`;

/** The context of one run. It changes with every message (time, food), so it follows the rules. */
export function contextText(session: DotSession, context: DotContext) {
  const { user, dot } = session;
  const kg = context.weight;
  const weight = kg
    ? `${user.units === 'imperial' ? Math.round(kg.kg * 2.20462) : kg.kg} ${weightUnit(user.units)} (${kg.date})`
    : 'not logged';
  const today = session.days.get(user.today) ?? [];
  const eaten = totalsOf(today);
  const targets = session.targets;
  const lines = [
    `Now: ${user.today} (${weekdayOf(user.today)}) ${user.nowTime}, time zone ${user.timeZone}. Units: ${weightUnit(user.units)}. App language: ${user.language}.`,
    `You are "${dot.name}". Purpose: ${session.purpose ?? 'not saved yet'}.`,
    context.knowsUser ? '' : 'The user has not written to you yet.',
    `User: ${context.firstName || 'no name'}, sex ${context.sex ?? 'not set'}, age ${context.age ?? 'unknown'}, height ${context.heightCm ? `${context.heightCm} cm` : 'unknown'}, body weight ${weight}, training goal ${context.goal ?? 'not set'}, experience ${context.experience ?? 'not set'}.`,
    context.plan
      ? `Plan: "${context.plan.name}", ${context.plan.sessionsPerWeek} workouts a week.`
      : 'No active plan.',
    context.workouts.length
      ? `Workouts in the last 14 days: ${context.workouts.map((w) => `${w.day} ${w.name}`).join('; ')}.`
      : 'No workouts in the last 14 days.',
    targets ? `Daily targets: ${macrosText(targets)}.` : 'Daily targets: not set yet.',
    today.length
      ? `Eaten today (id · time · food · energy · macros), ${macrosText(eaten)} in total${targets ? `, left: ${macrosText(remainingOf(targets, eaten))}` : ''}:`
      : 'Eaten today: nothing logged.',
    ...today.map(entryLine),
    session.routines.length
      ? 'Your routines (id · title · when · state · what to write):'
      : 'Your routines: none.',
    ...session.routines.map(
      (r) =>
        `- ${r.id} · ${r.title} · ${weekdaysText(r.weekdays)} at ${r.time} · ${r.enabled ? 'on' : 'off'} · ${r.instruction}`,
    ),
  ];
  return lines.filter(Boolean).join('\n');
}
