// deno test --allow-env supabase/functions/_shared/dots/dots.test.ts
// A dot's schedule, its tools on a session held in memory, and the chat loop with OpenAI
// faked.
import { assert, assertEquals } from 'jsr:@std/assert@1';

import type { FoodEntry } from './nutrition.ts';
import { contextText } from './prompt.ts';
import { instantOf, isTime, isTimeZone, localParts, mayCheckIn, nextRun } from './schedule.ts';
import { blocksOf, DOT_TOOLS, type DotSession, runDotTool } from './tools.ts';

Deno.env.set('OPENAI_API_KEY', 'test-key');
const { runDot } = await import('./chat.ts');

const BERLIN = 'Europe/Berlin';

const entry = (
  id: string,
  time: string,
  name: string,
  kcal: number,
  protein: number,
): FoodEntry => ({
  id,
  date: '2026-12-02',
  time,
  name,
  amount: null,
  kcal,
  protein,
  carbs: 10,
  fat: 5,
});

/** A dot on Wednesday 2026-12-02 at 13:05 in Berlin, with one entry from the morning. */
function session(extra: Partial<DotSession> = {}): DotSession {
  let ids = 0;
  return {
    user: {
      today: '2026-12-02',
      nowTime: '13:05',
      timeZone: BERLIN,
      units: 'metric',
      language: 'de',
    },
    now: new Date('2026-12-02T12:05:00Z'),
    dot: { id: 'dot-1', name: 'Kalorien' },
    purpose: null,
    targets: { kcal: 2400, protein: 160, carbs: 260, fat: 70 },
    targetHistory: [
      { date: '2026-11-01', targets: { kcal: 2800, protein: 150, carbs: 340, fat: 80 } },
      { date: '2026-12-01', targets: { kcal: 2400, protein: 160, carbs: 260, fat: 70 } },
    ],
    routines: [],
    days: new Map([['2026-12-02', [entry('e1', '08:10', 'Haferflocken', 400, 20)]]]),
    loadDay: () => Promise.resolve([]),
    loadTraining: () => Promise.reject(new Error('not needed')),
    newId: () => `new-${++ids}`,
    added: [],
    removed: [],
    todayChanged: false,
    newTargets: null,
    newPurpose: null,
    routineOps: [],
    events: [],
    shown: null,
    ...extra,
  };
}

const CHICKEN = {
  name: 'Hühnchen mit Brokkoli',
  amount: '350 g',
  kcal: 520,
  protein_g: 48,
  carbs_g: 22,
  fat_g: 24.44,
};

Deno.test('schedule: a time zone’s day, time and weekday', () => {
  assertEquals(localParts(new Date('2026-12-02T23:30:00Z'), BERLIN), {
    day: '2026-12-03',
    time: '00:30',
    weekday: 4,
  });
  assertEquals(instantOf('2026-12-02', '20:00', BERLIN).toISOString(), '2026-12-02T19:00:00.000Z');
  assertEquals(instantOf('2026-07-01', '20:00', BERLIN).toISOString(), '2026-07-01T18:00:00.000Z');
  assert(isTimeZone(BERLIN) && !isTimeZone('Mars/Olympus') && !isTimeZone(''));
  assert(isTime('07:05') && !isTime('7:05') && !isTime('24:00'));
});

Deno.test('schedule: the next run is today if the time is still ahead, else the next day', () => {
  const noon = new Date('2026-12-02T12:05:00Z');
  assertEquals(nextRun('20:00', null, BERLIN, noon).toISOString(), '2026-12-02T19:00:00.000Z');
  assertEquals(nextRun('09:00', null, BERLIN, noon).toISOString(), '2026-12-03T08:00:00.000Z');
  // Mondays and Fridays; the 2nd is a Wednesday.
  assertEquals(nextRun('09:00', '15', BERLIN, noon).toISOString(), '2026-12-04T08:00:00.000Z');
  // Only Wednesdays, and today's time has passed: a week on.
  assertEquals(nextRun('09:00', '3', BERLIN, noon).toISOString(), '2026-12-09T08:00:00.000Z');
  // Across the change to summer time (29 March 2026) the local time stays.
  const before = new Date('2026-03-28T20:00:00Z');
  assertEquals(nextRun('20:00', null, BERLIN, before).toISOString(), '2026-03-29T18:00:00.000Z');
});

Deno.test('schedule: check-ins keep to the day', () => {
  assert(mayCheckIn('08:00') && mayCheckIn('21:30') && mayCheckIn('13:05'));
  assert(!mayCheckIn('07:59') && !mayCheckIn('21:31') && !mayCheckIn('02:00'));
});

Deno.test('log_food: adds the entries and shows what is left of the day', async () => {
  const s = session();
  const result = await runDotTool('log_food', { items: [CHICKEN], date: null, time: null }, s);
  assertEquals(result.logged, [{ id: 'new-1', name: 'Hühnchen mit Brokkoli', kcal: 520 }]);
  assertEquals(result.day_total, { kcal: 920, protein_g: 68, carbs_g: 32, fat_g: 29.4 });
  assertEquals(result.remaining, { kcal: 1480, protein_g: 92, carbs_g: 228, fat_g: 40.6 });
  assertEquals(s.added.length, 1);
  assertEquals(s.added[0].time, '13:05');
  assertEquals(blocksOf(s), [
    { type: 'logged', added: { kcal: 520, protein: 48, carbs: 22, fat: 24.4 } },
    {
      type: 'remaining',
      targets: { kcal: 2400, protein: 160, carbs: 260, fat: 70 },
      before: { kcal: 400, protein: 20, carbs: 10, fat: 5 },
      added: { kcal: 520, protein: 48, carbs: 22, fat: 24.4 },
    },
  ]);
});

Deno.test('log_food: mistakes come back as errors and log nothing', async () => {
  const s = session();
  const bad = [
    { items: [], date: null, time: null },
    { items: [{ ...CHICKEN, kcal: -5 }], date: null, time: null },
    { items: [{ ...CHICKEN, name: ' ' }], date: null, time: null },
    { items: [CHICKEN], date: '2026-12-03', time: null },
    { items: [CHICKEN], date: null, time: '25:00' },
  ];
  for (const args of bad) assert('error' in (await runDotTool('log_food', args, s)));
  assertEquals(s.added, []);
  assertEquals(blocksOf(s), []);
});

Deno.test('log_food: without targets it logs and shows only what it logged', async () => {
  const s = session({ targets: null, targetHistory: [] });
  const result = await runDotTool('log_food', { items: [CHICKEN], date: null, time: '12:30' }, s);
  assertEquals(result.remaining, null);
  assertEquals(s.added[0].time, '12:30');
  assertEquals(blocksOf(s), [
    { type: 'logged', added: { kcal: 520, protein: 48, carbs: 22, fat: 24.4 } },
  ]);
});

Deno.test('remove_food: a saved entry is removed, one logged in this run just goes', async () => {
  const s = session();
  await runDotTool('log_food', { items: [CHICKEN], date: null, time: null }, s);
  const result = await runDotTool('remove_food', { entry_ids: ['e1', 'new-1'] }, s);
  assertEquals(result.removed, 2);
  assertEquals(s.removed, ['e1']);
  assertEquals(s.added, []);
  assertEquals(blocksOf(s)[0], {
    type: 'remaining',
    targets: { kcal: 2400, protein: 160, carbs: 260, fat: 70 },
    before: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    added: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  });
  assert('error' in (await runDotTool('remove_food', { entry_ids: ['nope'] }, s)));
});

Deno.test('food_day: a list, or the recap once there are targets', async () => {
  const s = session();
  await runDotTool('food_day', { date: null, show: 'list' }, s);
  assertEquals(s.shown, {
    type: 'entries',
    date: '2026-12-02',
    entries: [{ time: '08:10', name: 'Haferflocken', kcal: 400 }],
    kcal: 400,
  });
  await runDotTool('food_day', { date: null, show: 'summary' }, s);
  assertEquals(s.shown?.type, 'recap');

  const none = session({ targets: null, targetHistory: [] });
  const result = await runDotTool('food_day', { date: null, show: 'summary' }, none);
  assertEquals(none.shown?.type, 'entries');
  assert(typeof result.note === 'string');

  // Another day is read once and kept.
  let reads = 0;
  const other = session({
    loadDay: () => {
      reads += 1;
      return Promise.resolve([{ ...entry('y1', '19:00', 'Pizza', 900, 35), date: '2026-12-01' }]);
    },
  });
  await runDotTool('food_day', { date: '2026-12-01', show: 'none' }, other);
  await runDotTool('remove_food', { entry_ids: ['y1'] }, other);
  assertEquals(reads, 1);
  assertEquals(other.removed, ['y1']);
  assertEquals(other.shown, null);
  // Yesterday's entry doesn't change what is left of today.
  assertEquals(blocksOf(other), []);
});

Deno.test('targets: a day is measured against the targets it had', async () => {
  const s = session({
    loadDay: (date) => Promise.resolve([{ ...entry('n1', '19:00', 'Pizza', 900, 35), date }]),
  });
  const november = await runDotTool('food_day', { date: '2026-11-20', show: 'summary' }, s);
  assertEquals((november.targets as { kcal: number }).kcal, 2800);
  assertEquals(s.shown?.type === 'recap' && s.shown.targets.kcal, 2800);
  // Before the first targets: the first ones.
  const october = await runDotTool('food_day', { date: '2026-10-05', show: 'none' }, s);
  assertEquals((october.targets as { kcal: number }).kcal, 2800);
  // New targets count from today; yesterday keeps its own.
  await runDotTool('set_targets', { kcal: 2000, protein_g: 170, carbs_g: 200, fat_g: 60 }, s);
  const today = await runDotTool('food_day', { date: null, show: 'none' }, s);
  const yesterday = await runDotTool('food_day', { date: '2026-12-01', show: 'none' }, s);
  assertEquals((today.targets as { kcal: number }).kcal, 2000);
  assertEquals((yesterday.targets as { kcal: number }).kcal, 2400);
});

Deno.test('set_targets: within sensible bounds, with one line under the answer', async () => {
  const s = session({ targets: null, targetHistory: [] });
  assert(
    'error' in
      (await runDotTool('set_targets', { kcal: 900, protein_g: 150, carbs_g: 80, fat_g: 40 }, s)),
  );
  await runDotTool('set_targets', { kcal: 2200, protein_g: 150, carbs_g: 240, fat_g: 70 }, s);
  await runDotTool('set_targets', { kcal: 2300, protein_g: 160, carbs_g: 250, fat_g: 70 }, s);
  assertEquals(s.newTargets, { kcal: 2300, protein: 160, carbs: 250, fat: 70 });
  assertEquals(s.events, [
    { event: 'targets_set', targets: { kcal: 2300, protein: 160, carbs: 250, fat: 70 } },
  ]);
});

Deno.test('routines: made, changed and deleted with a line each', async () => {
  const s = session();
  const recap = {
    title: 'Kalorien-Recap',
    instruction: "Recap of today's calories and macros against the targets.",
    time: '20:00',
    weekdays: null,
  };
  const created = await runDotTool('create_routine', recap, s);
  assertEquals(created, { id: 'new-1', next_run_at: '2026-12-02T19:00:00.000Z' });
  assert('error' in (await runDotTool('create_routine', { ...recap, time: '8 pm' }, s)));
  assert('error' in (await runDotTool('create_routine', { ...recap, weekdays: [0] }, s)));

  const updated = await runDotTool(
    'update_routine',
    { ...recap, id: 'new-1', time: '09:00', weekdays: [5, 1, 1] },
    s,
  );
  assertEquals(updated.next_run_at, '2026-12-04T08:00:00.000Z');
  assertEquals(s.routines[0].weekdays, '15');
  // All seven days are "every day".
  await runDotTool('update_routine', { ...recap, id: 'new-1', weekdays: [1, 2, 3, 4, 5, 6, 7] }, s);
  assertEquals(s.routines[0].weekdays, null);

  await runDotTool('delete_routine', { id: 'new-1' }, s);
  assertEquals(s.routines, []);
  assertEquals(
    s.routineOps.map((op) => op.op),
    ['create', 'update', 'update', 'delete'],
  );
  assertEquals(
    s.events.map((e) => e.event),
    ['routine_created', 'routine_updated', 'routine_updated', 'routine_deleted'],
  );
  assert('error' in (await runDotTool('delete_routine', { id: 'new-1' }, s)));

  for (let i = 0; i < 5; i++) await runDotTool('create_routine', recap, s);
  assert('error' in (await runDotTool('create_routine', recap, s)));
});

Deno.test('purpose and unknown tools', async () => {
  const s = session();
  await runDotTool('set_purpose', { purpose: '  Calories and   macros ' }, s);
  assertEquals(s.newPurpose, 'Calories and macros');
  assert('error' in (await runDotTool('build_workout', {}, s)));
  assert('error' in (await runDotTool('log_food', null, s)));
});

Deno.test('every tool is strict: all properties required, nothing else allowed', () => {
  const strict = (schema: Record<string, unknown>) => {
    if (schema.properties) {
      const properties = schema.properties as Record<string, Record<string, unknown>>;
      assertEquals(schema.required, Object.keys(properties));
      assertEquals(schema.additionalProperties, false);
      Object.values(properties).forEach(strict);
    }
    if (schema.items) strict(schema.items as Record<string, unknown>);
  };
  for (const tool of DOT_TOOLS) strict(tool.parameters);
  const names = DOT_TOOLS.map((t) => t.name);
  assertEquals(new Set(names).size, names.length);
  // Kai's tools that write (a workout, a swap) stay with Kai.
  assert(names.includes('trend') && !names.some((n) => /build|swap|propose/.test(n)));
});

Deno.test('context: the dot, the day and its routines', async () => {
  const s = session({ purpose: 'Calories and macros' });
  await runDotTool(
    'create_routine',
    { title: 'Recap', instruction: 'Recap of the day.', time: '20:00', weekdays: [1, 3] },
    s,
  );
  const text = contextText(s, {
    firstName: 'Timo',
    sex: 'male',
    age: 30,
    heightCm: 182,
    weight: { kg: 80, date: '2026-12-01' },
    goal: 'build_muscle',
    experience: 'intermediate',
    plan: null,
    workouts: [{ day: '2026-11-30', name: 'Push' }],
    knowsUser: false,
  });
  assert(text.includes('You are "Kalorien". Purpose: Calories and macros.'));
  assert(text.includes('Now: 2026-12-02 (Wednesday) 13:05, time zone Europe/Berlin.'));
  assert(text.includes('The user has not written to you yet.'));
  assert(text.includes('- e1 · 08:10 · Haferflocken · 400 kcal · 20 P / 10 C / 5 F'));
  assert(text.includes('left: 2000 kcal, 140 g protein, 250 g carbs, 65 g fat'));
  assert(text.includes('· Recap · Mon, Wed at 20:00 · on · Recap of the day.'));
});

/** A streamed Responses API answer: its text as one delta, then the finished response. */
function streamed(output: unknown[], text = '') {
  const events = [
    ...(text ? [{ type: 'response.output_text.delta', delta: text }] : []),
    {
      type: 'response.completed',
      response: { status: 'completed', output, usage: { input_tokens: 1000, output_tokens: 50 } },
    },
  ];
  return events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
}

Deno.test(
  'chat: runs the tools the model calls on the session, then streams its answer',
  async () => {
    const sent: { input: { type?: string; call_id?: string }[]; tools?: unknown[] }[] = [];
    const replies = [
      streamed(
        [
          {
            type: 'function_call',
            call_id: 'call_1',
            name: 'log_food',
            arguments: JSON.stringify({ items: [CHICKEN], date: null, time: null }),
          },
        ],
        'Let me',
      ),
      streamed(
        [{ type: 'message', content: [{ type: 'output_text', text: 'Rund **520 kcal**.' }] }],
        'Rund **520 kcal**.',
      ),
    ];
    globalThis.fetch = (_url, init) => {
      sent.push(JSON.parse(String(init?.body)));
      return Promise.resolve(new Response(replies[sent.length - 1]));
    };
    const s = session();
    const events: string[] = [];
    const reply = await runDot({
      session: s,
      context: 'Now: 2026-12-02',
      input: [{ role: 'user', content: 'Hühnchen mit Brokkoli' }],
      model: 'test-model',
      effort: 'low',
      timeoutMs: 1000,
      onEvent: (event) => events.push(event.type),
    });
    assert('answer' in reply);
    assertEquals(reply.answer, 'Rund **520 kcal**.');
    // What was written before the tool call is dropped.
    assertEquals(events, ['text', 'reset', 'text']);
    assertEquals(reply.calls.length, 1);
    assertEquals(reply.usage.requests, 2);
    assertEquals(s.added.length, 1);
    assert(sent[1].input.some((i) => i.type === 'function_call_output' && i.call_id === 'call_1'));

    // A check-in only writes: no tools go along.
    sent.length = 0;
    replies[0] = streamed(
      [{ type: 'message', content: [{ type: 'output_text', text: 'Na, wie läuft es?' }] }],
      'Na, wie läuft es?',
    );
    const checkin = await runDot({
      session: session(),
      context: 'Now: 2026-12-02',
      input: [{ role: 'user', content: '[App: Write a check-in.]' }],
      model: 'test-model',
      effort: null,
      tools: false,
      timeoutMs: 1000,
    });
    assert('answer' in checkin);
    assertEquals(sent[0].tools, undefined);
  },
);
