// What the coaches write by themselves (README, "Coaches"). The database calls this every five
// minutes with its shared secret (X-Webhook-Secret): the routines that are due run, and coaches
// whose user hasn't written for a day check in. Each message is saved like an answer
// (coaches/run.ts) and sent to the user's phones as a push notification.
import { hasPro } from '../_shared/account.ts';
import { finishRun, giveBack, type RunKind, runCoachTurn } from '../_shared/coaches/run.ts';
import { localParts, mayCheckIn, MISSED_AFTER_MS, nextRun } from '../_shared/coaches/schedule.ts';
import { admin, refuseAiRequest, reply } from '../_shared/common.ts';
import { MODELS } from '../_shared/models.ts';

const SECRET = Deno.env.get('COACHES_TICK_SECRET');
/** Optional: Expo's access token, if the project requires one for sending. */
const EXPO_TOKEN = Deno.env.get('EXPO_ACCESS_TOKEN');
const PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Read per call; what doesn't fit waits for the next call. */
const ROUTINES_PER_TICK = 40;
const CHECKINS_PER_TICK = 20;
/** Messages written at the same time. */
const PARALLEL = 4;
/** No new message starts this long into a call, so the call ends before the next one. */
const BUDGET_MS = 100_000;
const TIMEOUT_MS = 60_000;
const PUSH_BODY_MAX = 240;

interface RoutineRow {
  id: string;
  coach_id: string;
  user_id: string;
  title: string;
  instruction: string;
  time: string;
  weekdays: string | null;
  time_zone: string;
  next_run_at: string;
}

interface CheckinRow {
  coach_id: string;
  user_id: string;
  time_zone: string;
  last_checkin_at: string | null;
}

/** Whether the request carries the database's shared secret (compared in constant time). */
function fromDatabase(req: Request) {
  const given = req.headers.get('X-Webhook-Secret');
  if (!SECRET || !given) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(SECRET);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Runs `work` on every item, PARALLEL at a time, until the budget is spent. */
async function forEach<T>(items: T[], deadline: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const lane = async () => {
    while (next < items.length && performance.now() < deadline) {
      const item = items[next++];
      try {
        await work(item);
      } catch (error) {
        console.error('A coach message failed', error);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, lane));
}

/** The answer as a notification's text: without the bold marks, cut to a few lines. */
function pushText(answer: string) {
  const text = answer.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  return text.length > PUSH_BODY_MAX ? `${text.slice(0, PUSH_BODY_MAX - 1).trimEnd()}…` : text;
}

/** Sends a coach's message to the user's phones; tokens Expo no longer knows are removed. */
async function push(userId: string, coachId: string, coachName: string, answer: string) {
  const { data: tokens } = await admin.from('push_tokens').select('token').eq('user_id', userId);
  if (!tokens?.length) return;
  const response = await fetch(PUSH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(EXPO_TOKEN ? { Authorization: `Bearer ${EXPO_TOKEN}` } : {}),
    },
    body: JSON.stringify(
      tokens.map(({ token }) => ({
        to: token,
        title: coachName,
        body: pushText(answer),
        sound: 'default',
        // Android: the channel the app made for them (push-token.ts).
        channelId: 'coaches',
        data: { url: `/coaches/${coachId}` },
      })),
    ),
  });
  if (!response.ok) {
    console.error('Sending the push notifications failed', response.status, await response.text());
    return;
  }
  const { data } = (await response.json()) as {
    data?: { status: string; details?: { error?: string } }[];
  };
  const gone = tokens
    .filter((_, i) => data?.[i]?.details?.error === 'DeviceNotRegistered')
    .map(({ token }) => token);
  if (gone.length) await admin.from('push_tokens').delete().in('token', gone);
}

/** Per call: whether a user may get messages (Pro, and agreed to the coach). */
function allowance() {
  const known = new Map<string, Promise<boolean>>();
  const check = async (userId: string) => {
    const [pro, { data }] = await Promise.all([
      hasPro(userId),
      admin.from('profiles').select('coach_consent_at').eq('id', userId).maybeSingle(),
    ]);
    return pro && !!data?.coach_consent_at;
  };
  return (userId: string) => {
    let allowed = known.get(userId);
    if (!allowed) known.set(userId, (allowed = check(userId)));
    return allowed;
  };
}

/** Lets the coach write and sends the message; true when it was sent. */
async function write(
  kind: Extract<RunKind, 'routine' | 'checkin'>,
  userId: string,
  coachId: string,
  routine?: { title: string; instruction: string },
) {
  const { data: slot, error } = await admin.rpc('start_coach_thread_run', {
    p_user_id: userId,
    p_coach_id: coachId,
    p_kind: kind,
    p_daily_limit: 0,
    p_monthly_limit: 0,
  });
  if (error || !slot?.run) throw error ?? new Error('No run');
  const result = await runCoachTurn({
    kind,
    runId: slot.run,
    userId,
    coachId,
    questionId: null,
    answerId: crypto.randomUUID(),
    timeZone: null,
    language: null,
    routine,
    model: MODELS.coachesBackground,
    timeoutMs: TIMEOUT_MS,
  });
  if (!result.ok) {
    if (result.billed) await finishRun(slot.run, result.error === 'refused' ? 'refused' : 'failed');
    else await giveBack(slot.run);
    return false;
  }
  await push(userId, coachId, result.coachName, result.answer);
  return true;
}

Deno.serve(async (req) => {
  const refused = refuseAiRequest(req);
  if (refused) return refused;
  if (!fromDatabase(req)) return reply(401, { error: 'unauthorized' });

  const deadline = performance.now() + BUDGET_MS;
  const now = new Date();
  const allowed = allowance();
  let routinesSent = 0;
  let checkinsSent = 0;

  const due = await admin
    .from('coach_routines')
    .select('id, coach_id, user_id, title, instruction, time, weekdays, time_zone, next_run_at')
    .eq('enabled', true)
    .lte('next_run_at', now.toISOString())
    .order('next_run_at')
    .limit(ROUTINES_PER_TICK);
  if (due.error) console.error('Reading the due routines failed', due.error);
  await forEach((due.data ?? []) as RoutineRow[], deadline, async (routine) => {
    const onTime = now.getTime() - Date.parse(routine.next_run_at) <= MISSED_AFTER_MS;
    // Moving the next run on claims this one: a call that runs at the same time gets no row.
    const { data: claimed } = await admin
      .from('coach_routines')
      .update({
        next_run_at: nextRun(
          routine.time,
          routine.weekdays,
          routine.time_zone,
          new Date(),
        ).toISOString(),
        ...(onTime ? { last_run_at: now.toISOString() } : {}),
      })
      .eq('id', routine.id)
      .eq('next_run_at', routine.next_run_at)
      .select('id');
    if (!claimed?.length || !onTime || !(await allowed(routine.user_id))) return;
    if (await write('routine', routine.user_id, routine.coach_id, routine)) routinesSent += 1;
  });

  const quiet = await admin.rpc('coaches_due_checkins', { p_limit: CHECKINS_PER_TICK });
  if (quiet.error) console.error('Reading the due check-ins failed', quiet.error);
  // One per user and call: the database's "two a day" counts what earlier calls sent.
  const users = new Set<string>();
  const checkins = ((quiet.data ?? []) as CheckinRow[]).filter((row) => {
    if (users.has(row.user_id) || !mayCheckIn(localParts(now, row.time_zone).time)) return false;
    users.add(row.user_id);
    return true;
  });
  await forEach(checkins, deadline, async (row) => {
    if (!(await allowed(row.user_id))) return;
    // Claimed like a routine, so a failed check-in also waits a day.
    const claim = admin
      .from('coach_state')
      .update({ last_checkin_at: new Date().toISOString() })
      .eq('coach_id', row.coach_id);
    const { data: claimed } = await (
      row.last_checkin_at
        ? claim.eq('last_checkin_at', row.last_checkin_at)
        : claim.is('last_checkin_at', null)
    ).select('coach_id');
    if (!claimed?.length) return;
    if (await write('checkin', row.user_id, row.coach_id)) checkinsSent += 1;
  });

  console.log(`coaches-tick: ${routinesSent} routines, ${checkinsSent} check-ins`);
  return reply(200, { routines: routinesSent, checkins: checkinsSent });
});
