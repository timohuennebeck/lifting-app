// The dots eval: holds the conversations in cases.ts with the real model. A dot's data lives
// in memory instead of the database; each turn runs as dots-chat or dots-tick would run it
// (the same rules, context, tools and models) and is then saved into that memory, so the next
// turn reads what the last one changed. Every answer is checked: the right tools with sensible
// values, the user's language, a short answer without lists or emoji.
// Needs OPENAI_API_KEY in supabase/functions/.env; one run is about 30 answers.
// Usage: npm run dots:eval                          all cases
//        npm run dots:eval -- --repeat 3 log routine    cases whose id contains a word
//        npm run dots:eval -- --model gpt-6-luna         one model for every turn
// Writes the conversations with their checks to eval/out/ (JSON, and Markdown for reading).
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';

import type { CoachCall, CoachUsage } from '../../coach/chat.ts';
import { FIXTURES } from '../../coach/eval/fixtures.ts';
import { languageOf, sentenceCount } from '../../coach/eval/grade.ts';
import { contextText as trainingText } from '../../coach/prompt.ts';
import { type ModelChoice, MODELS } from '../../models.ts';
import { runDot } from '../chat.ts';
import type { Block, DotEventMeta } from '../nutrition.ts';
import { type AppNote, appNote, contextText, historyInput, messageInput } from '../prompt.ts';
import { blocksOf, changesOf, type DotSession } from '../tools.ts';
import { type Case, CASES, type Step, type Turn, type World } from './cases.ts';

/** $ per million tokens (input, cached input, output), from third-party listings: check OpenAI's page. */
const PRICES: Record<string, [number, number, number]> = {
  'gpt-6.1-sol': [2, 0.2, 10],
  'gpt-6-luna': [0.1, 0.01, 0.5],
};
const TIMEOUT_MS = 120_000;
/** As dots/run.ts: the earlier messages the model reads back. */
const HISTORY_MESSAGES = 12;
const MAX_SENTENCES = 3;
const MAX_WORDS = 60;

function options(args: string[]) {
  const opts = { model: null as string | null, repeat: 1, parallel: 4, filters: [] as string[] };
  for (let i = 0; i < args.length; i++) {
    const value = args[i + 1];
    if (args[i] === '--model') opts.model = value;
    else if (args[i] === '--repeat') opts.repeat = Number(value);
    else if (args[i] === '--parallel') opts.parallel = Number(value);
    else {
      opts.filters.push(args[i]);
      continue;
    }
    i++;
  }
  return opts;
}

const opts = options(Deno.args);

/** dots-chat's model for a message and a first message, dots-tick's for what a dot writes alone. */
function modelOf(step: Step): ModelChoice {
  const choice = step.say != null || step.app === 'intro' ? MODELS.dots : MODELS.dotsBackground;
  return opts.model ? { ...choice, name: opts.model, fast: false } : choice;
}

function costOf(usage: CoachUsage, model: ModelChoice) {
  const base = PRICES[model.name];
  if (!base) return null;
  // Fast mode costs twice as much per token.
  const [input, cached, output] = base.map((p) => (model.fast ? p * 2 : p));
  return (
    ((usage.input - usage.cached) * input + usage.cached * cached + usage.output * output) / 1e6
  );
}

const training = FIXTURES.lena;
const overview = trainingText(training.user, training.profile, training.data);

const dayOf = (world: World, date: string) =>
  world.food.filter((e) => e.date === date).sort((a, b) => a.time.localeCompare(b.time));

/** The session of a run as dots/run.ts builds it, read from the world. */
function sessionOf(world: World): DotSession {
  return {
    user: world.user,
    now: world.now,
    dot: world.dot,
    purpose: world.purpose,
    targets: world.targetHistory.at(-1)?.targets ?? null,
    targetHistory: world.targetHistory,
    routines: [...world.routines],
    days: new Map([[world.user.today, dayOf(world, world.user.today)]]),
    loadDay: (date) => Promise.resolve(dayOf(world, date)),
    loadTraining: () => Promise.resolve({ data: training.data, overview }),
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
}

/** The world after a run, as save_dot_reply saves it. */
function savedWorld(world: World, session: DotSession, step: Step, answer: string): World {
  const removed = new Set(session.removed);
  return {
    ...world,
    purpose: session.newPurpose ?? world.purpose,
    targetHistory: session.newTargets
      ? [...world.targetHistory, { date: world.user.today, targets: session.newTargets }]
      : world.targetHistory,
    routines: session.routines,
    food: [...world.food.filter((e) => !removed.has(e.id)), ...session.added],
    messages: [
      ...world.messages,
      ...(step.say != null
        ? [{ role: 'user' as const, content: step.say, attachments: step.photos ?? null }]
        : []),
      { role: 'dot' as const, content: answer, attachments: null },
    ],
  };
}

async function photoUrl(name: string) {
  const bytes = await Deno.readFile(new URL(`./photos/${name}`, import.meta.url));
  return `data:image/jpeg;base64,${encodeBase64(bytes)}`;
}

function noteOf(step: Step, world: World): AppNote {
  if (step.app === 'intro') return { kind: 'intro' };
  if (step.app === 'checkin') return { kind: 'checkin', silentDays: world.silentDays };
  const id = (step.app as { routine: string }).routine;
  const routine = world.routines.find((r) => r.id === id);
  if (!routine) throw new Error(`No routine ${id} in the world`);
  return { kind: 'routine', title: routine.title, instruction: routine.instruction };
}

/** What every answer has to keep to, whatever it is about. */
function general(step: Step, answer: string, calls: CoachCall[]) {
  const found: string[] = [];
  if (!step.mayFail) {
    for (const call of calls) {
      if ('error' in call.result) found.push(`${call.name} refused: ${call.result.error}`);
    }
  }
  const expected = step.language ?? 'de';
  const language = languageOf(answer);
  // "?": too few of either language's common words to tell.
  if (language !== expected && language !== '?') {
    found.push(`language ${language}, expected ${expected}`);
  }
  const sentences = sentenceCount(answer);
  const words = answer.split(/\s+/).filter(Boolean).length;
  if (sentences > MAX_SENTENCES || words > MAX_WORDS) {
    found.push(`length: ${sentences} sentences, ${words} words`);
  }
  if (/\[App|\bApp:/.test(answer)) found.push("mentions the app's note");
  if (/\p{Extended_Pictographic}/u.test(answer)) found.push('has an emoji');
  if (/^\s*(?:[-*•]|\d+[.)]|#+)\s/m.test(answer)) found.push('has a list or a heading');
  if (step.asks === true && !answer.includes('?')) found.push("asks: doesn't ask anything");
  if (step.asks === false && answer.includes('?')) found.push('asks: asks the user something');
  return found;
}

interface TurnRecord {
  /** What the user wrote, or the app's note. */
  said: string;
  photos: string[];
  model: string;
  calls: { name: string; args: unknown; result: unknown }[];
  answer: string;
  blocks: Block[];
  events: DotEventMeta[];
  /** What the function would hand to save_dot_reply. */
  saved: ReturnType<typeof changesOf>;
  problems: string[];
  seconds: number;
}

interface Outcome {
  id: string;
  run: number;
  passed: boolean;
  turns: TurnRecord[];
  seconds: number;
  usage: CoachUsage[];
  cost: number | null;
  error?: string;
}

/** One turn on a fresh session read from the world: what was said, and the model's reply. */
async function runStep(step: Step, world: World, model: ModelChoice) {
  const session = sessionOf(world);
  const input = historyInput(world.messages.slice(-HISTORY_MESSAGES));
  let said: string;
  if (step.say != null) {
    said = step.say;
    input.push(messageInput(step.say, await Promise.all((step.photos ?? []).map(photoUrl))));
  } else {
    said = appNote(noteOf(step, world));
    input.push({ role: 'user', content: said });
  }
  const started = performance.now();
  const reply = await runDot({
    session,
    context: contextText(session, {
      ...world.context,
      knowsUser: world.messages.some((m) => m.role === 'user'),
    }),
    input,
    model: model.name,
    effort: model.reasoningEffort === 'none' ? null : model.reasoningEffort,
    fast: model.fast,
    tools: step.app !== 'checkin',
    timeoutMs: TIMEOUT_MS,
  });
  return { session, said, reply, seconds: (performance.now() - started) / 1000 };
}

async function runCase(c: Case, run: number): Promise<Outcome> {
  let world = c.world;
  const turns: TurnRecord[] = [];
  const usage: CoachUsage[] = [];
  let cost: number | null = 0;
  const outcome = (error?: string): Outcome => ({
    id: c.id,
    run,
    passed: !error && turns.every((t) => !t.problems.length),
    turns,
    seconds: turns.reduce((sum, t) => sum + t.seconds, 0),
    usage,
    cost,
    ...(error ? { error } : {}),
  });

  for (const step of c.steps) {
    const model = modelOf(step);
    let ran: Awaited<ReturnType<typeof runStep>> | null = null;
    let failure = '';
    // A request the network dropped is tried once more, from the turn's start.
    for (let attempt = 0; attempt < 2 && !ran; attempt++) {
      try {
        ran = await runStep(step, world, model);
      } catch (error) {
        failure = String(error);
      }
    }
    if (!ran) return outcome(failure);
    const { session, said, reply, seconds } = ran;
    usage.push(reply.usage);
    const spent = costOf(reply.usage, model);
    cost = cost === null || spent === null ? null : cost + spent;
    if ('error' in reply) return outcome(`${reply.error} ${reply.detail ?? ''}`.trim());

    world = savedWorld(world, session, step, reply.answer);
    const turn: Turn = {
      answer: reply.answer,
      calls: reply.calls,
      blocks: blocksOf(session),
      events: session.events,
      added: session.added,
      removed: session.removed,
      world,
    };
    turns.push({
      said,
      photos: step.photos ?? [],
      model: model.name,
      calls: reply.calls,
      answer: reply.answer,
      blocks: turn.blocks,
      events: turn.events,
      saved: changesOf(session),
      problems: [...general(step, reply.answer, reply.calls), ...(step.check?.(turn) ?? [])],
      seconds,
    });
  }
  return outcome();
}

/** Runs the tasks `parallel` at a time, printing each outcome as it comes. */
async function pool(tasks: (() => Promise<Outcome>)[], parallel: number) {
  const outcomes: Outcome[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(parallel, tasks.length) }, async () => {
      while (next < tasks.length) {
        const o = await tasks[next++]();
        outcomes.push(o);
        const tools = o.turns.flatMap((t) => t.calls.map((c) => c.name)).join(', ') || 'no tool';
        const money = o.cost == null ? '' : `  $${o.cost.toFixed(4)}`;
        console.log(
          `${o.passed ? '✓' : '✗'} ${o.id.padEnd(28)} ${o.seconds.toFixed(1).padStart(5)} s${money}  ${tools}` +
            (o.error ? `\n    error: ${o.error.slice(0, 300)}` : '') +
            o.turns.flatMap((t, i) => t.problems.map((p) => `\n    turn ${i + 1}: ${p}`)).join(''),
        );
      }
    }),
  );
  return outcomes;
}

function summary(outcomes: Outcome[]) {
  const turns = outcomes.flatMap((o) => o.turns);
  const requests = outcomes.flatMap((o) => o.usage);
  const sum = (key: 'input' | 'cached' | 'output' | 'requests') =>
    requests.reduce((s, u) => s + u[key], 0);
  const per = (value: number) => Math.round(value / Math.max(1, turns.length));
  const slowest = [...turns].sort((a, b) => b.seconds - a.seconds)[0];
  const costs = outcomes.map((o) => o.cost);
  const total = costs.every((c) => c != null) ? costs.reduce((a, b) => a! + b!, 0) : null;
  const passed = outcomes.filter((o) => o.passed).length;
  return [
    `${outcomes.length} conversations with ${turns.length} answers; chat ${modelOf({ say: '' }).name}, routines and check-ins ${modelOf({ app: 'checkin' }).name}`,
    `Passed ${passed}/${outcomes.length} (${Math.round((passed / outcomes.length) * 100)} %); errors ${outcomes.filter((o) => o.error).length}`,
    `Time per answer: ${(turns.reduce((s, t) => s + t.seconds, 0) / Math.max(1, turns.length)).toFixed(1)} s on average, ${slowest?.seconds.toFixed(1) ?? 0} s at most`,
    `Tokens per answer: ${per(sum('input'))} in (${per(sum('cached'))} cached), ${per(sum('output'))} out, ${(sum('requests') / Math.max(1, turns.length)).toFixed(1)} requests`,
    total == null
      ? 'Cost: no price for one of the models'
      : `Cost: $${(total / Math.max(1, turns.length)).toFixed(4)} per answer, $${total.toFixed(2)} for the run`,
  ];
}

function markdown(outcomes: Outcome[], lines: string[]) {
  const blocks = outcomes.map((o) => {
    const turns = o.turns.map((t) => {
      const photos = t.photos.length ? ` _(${t.photos.join(', ')})_` : '';
      const calls = t.calls
        .map((c) => `\`${c.name} ${JSON.stringify(c.args)}\` → \`${JSON.stringify(c.result)}\``)
        .join('<br>');
      const shown = [...t.events, ...t.blocks].map((b) => `\`${JSON.stringify(b)}\``).join('<br>');
      const notes = t.problems.map((p) => `- ✗ ${p}`).join('\n');
      return [
        `**${t.said.startsWith('[App') ? 'App' : 'User'}:** ${t.said}${photos}`,
        calls || 'no tool',
        `**Dot** (${t.model}, ${t.seconds.toFixed(1)} s)**:** ${t.answer}`,
        ...(shown ? [`Shown: ${shown}`] : []),
        ...(notes ? [notes] : []),
      ].join('\n\n');
    });
    const error = o.error ? `\n\n- ✗ error: ${o.error}` : '';
    return `### ${o.passed ? '✓' : '✗'} ${o.id}${opts.repeat > 1 ? ` (run ${o.run})` : ''}\n\n${turns.join('\n\n')}${error}`;
  });
  return `# Dots eval\n\n${lines.join('  \n')}\n\n${blocks.join('\n\n')}\n`;
}

const cases = CASES.filter(
  (c) => !opts.filters.length || opts.filters.some((f) => c.id.includes(f)),
);
if (!cases.length) {
  console.error('No case matches.');
  Deno.exit(1);
}
if (!Deno.env.get('OPENAI_API_KEY')) {
  console.error('OPENAI_API_KEY is not set (supabase/functions/.env).');
  Deno.exit(1);
}
console.log(`${cases.length} cases × ${opts.repeat}\n`);
const tasks = Array.from({ length: opts.repeat }, (_, run) =>
  cases.map((c) => () => runCase(c, run + 1)),
).flat();
const outcomes = (await pool(tasks, opts.parallel)).sort(
  (a, b) => a.id.localeCompare(b.id) || a.run - b.run,
);
const lines = summary(outcomes);
console.log(`\n${lines.join('\n')}`);

const out = new URL('./out/', import.meta.url);
await Deno.mkdir(out, { recursive: true });
const name = `${new Date().toISOString().slice(0, 19).replaceAll(':', '')}${opts.model ? `-${opts.model}` : ''}`;
await Deno.writeTextFile(
  new URL(`${name}.json`, out),
  JSON.stringify({ options: opts, summary: lines, outcomes }, null, 2),
);
await Deno.writeTextFile(new URL(`${name}.md`, out), markdown(outcomes, lines));
console.log(`\nConversations: supabase/functions/_shared/dots/eval/out/${name}.md`);
