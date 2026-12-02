// A message to one of the user's coaches (README, "Coaches"), or a new coach's first message
// (`intro`). The function checks the user (signed in, 16+, Pro, limits), lets the coach answer
// and streams the answer back as server-sent events. Only a complete answer is saved, with the
// user's message and everything the coach did (coaches/run.ts); PowerSync brings it to the app.
import { COACH_MIN_AGE, hasPro, isOldEnough } from '../_shared/account.ts';
import type { CoachStreamEvent } from '../_shared/coaches/chat.ts';
import { finishRun, giveBack, runCoachTurn } from '../_shared/coaches/run.ts';
import { admin, envLimit, isUuid, refuseAiRequest, reply, requestUser } from '../_shared/common.ts';
import { eventStream } from '../_shared/event-stream.ts';
import { COACH_PHOTOS_MAX, COACH_THREAD_MESSAGE_MAX } from '../_shared/limits.ts';
import { MODELS } from '../_shared/models.ts';
import { type AppLanguage, isAppLanguage } from '../_shared/plan-events.ts';

/** Messages per user in 24 hours and in 30 days, over all coaches; logging a day's food takes many. */
const DAILY_LIMIT = envLimit('COACHES_DAILY_LIMIT', 60);
const MONTHLY_LIMIT = envLimit('COACHES_MONTHLY_LIMIT', 1000);
const TIMEOUT_MS = 60_000;
/** A first message being written this recently is still on its way. */
const INTRO_PENDING_MS = 2 * 60_000;
const PHOTO_NAME = /^[A-Za-z0-9_-]{1,64}\.jpg$/;

/** What the app streams back. */
type Event =
  | CoachStreamEvent
  /** First: the ids the saved messages will have, so the app can swap them in. */
  | { type: 'start'; questionId: string | null; answerId: string }
  /** The answer is complete and saved. */
  | { type: 'done' }
  | { type: 'error'; error: 'failed' | 'refused' };

interface Job {
  userId: string;
  coachId: string;
  runId: string;
  /** null: the coach's first message. */
  message: { text: string; attachments: string[] } | null;
  timeZone: string | null;
  language: AppLanguage;
}

/** The photos' bucket paths, which the app uploaded under "<user id>/<coach id>/"; null if not. */
function photoPaths(value: unknown, userId: string, coachId: string) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > COACH_PHOTOS_MAX) return null;
  const prefix = `${userId}/${coachId}/`;
  const paths: string[] = [];
  for (const path of value) {
    if (typeof path !== 'string' || !path.startsWith(prefix)) return null;
    if (!PHOTO_NAME.test(path.slice(prefix.length))) return null;
    paths.push(path);
  }
  return new Set(paths).size === paths.length ? paths : null;
}

async function answer(job: Job, send: (event: Event) => void, signal: AbortSignal) {
  const questionId = job.message ? crypto.randomUUID() : null;
  const answerId = crypto.randomUUID();
  send({ type: 'start', questionId, answerId });
  const result = await runCoachTurn({
    kind: job.message ? 'chat' : 'intro',
    runId: job.runId,
    userId: job.userId,
    coachId: job.coachId,
    questionId,
    answerId,
    timeZone: job.timeZone,
    language: job.language,
    message: job.message ?? undefined,
    model: MODELS.coaches,
    timeoutMs: TIMEOUT_MS,
    signal,
    onEvent: send,
  });
  if (result.ok) return send({ type: 'done' });
  if (result.billed) await finishRun(job.runId, result.error === 'refused' ? 'refused' : 'failed');
  else await giveBack(job.runId);
  send({ type: 'error', error: result.error === 'refused' ? 'refused' : 'failed' });
}

Deno.serve(async (req) => {
  const refused = refuseAiRequest(req);
  if (refused) return refused;
  const userId = (await requestUser(req))?.id;
  if (!userId) return reply(401, { error: 'unauthorized' });

  const body = await req.json().catch(() => ({}));
  const coachId = body.coachId;
  const intro = body.intro === true;
  const text = typeof body.message === 'string' ? body.message.trim() : '';
  const language = body.language;
  if (!isUuid(coachId) || !isAppLanguage(language)) return reply(400, { error: 'bad_request' });
  const attachments = intro ? [] : photoPaths(body.attachments, userId, coachId);
  if (
    !attachments ||
    text.length > COACH_THREAD_MESSAGE_MAX ||
    (intro ? text !== '' : !text && !attachments.length)
  ) {
    return reply(400, { error: 'bad_request' });
  }

  // Started together; the answers are checked in order (age, Pro, coach).
  const pro = hasPro(userId);
  const [{ data: profile }, coach] = await Promise.all([
    admin
      .from('profiles')
      .select('birth_date, coach_consent_at')
      .eq('id', userId)
      .maybeSingle<{ birth_date: string | null; coach_consent_at: string | null }>(),
    admin.from('coaches').select('id').eq('id', coachId).eq('user_id', userId).maybeSingle(),
  ]);
  if (!profile || !isOldEnough(profile.birth_date, COACH_MIN_AGE)) {
    return reply(403, { error: 'too_young' });
  }
  if (!(await pro)) return reply(403, { error: 'not_pro' });
  if (!coach.data) return reply(404, { error: 'coach_not_found' });

  if (intro) {
    // Once per coach: not when it has written already or is writing right now.
    const [written, writing] = await Promise.all([
      admin.from('coach_thread_messages').select('id').eq('coach_id', coachId).limit(1),
      admin
        .from('coach_thread_runs')
        .select('id')
        .eq('coach_id', coachId)
        .eq('status', 'pending')
        .gt('created_at', new Date(Date.now() - INTRO_PENDING_MS).toISOString())
        .limit(1),
    ]);
    if (written.data?.length || writing.data?.length) return reply(409, { error: 'exists' });
  }

  const { data: slot, error } = await admin.rpc('start_coach_thread_run', {
    p_user_id: userId,
    p_coach_id: coachId,
    p_kind: intro ? 'intro' : 'chat',
    p_daily_limit: DAILY_LIMIT,
    p_monthly_limit: MONTHLY_LIMIT,
  });
  if (error || !slot) {
    console.error('Starting the coach run failed', error);
    return reply(500, { error: 'failed' });
  }
  if (slot.limit) {
    const count = slot.limit === 'daily' ? DAILY_LIMIT : MONTHLY_LIMIT;
    return reply(429, { error: 'limit', limit: slot.limit, count, retryAt: slot.retry_at });
  }

  // Writing to a coach is the consent, also after a withdrawal; recorded before any data goes
  // to OpenAI.
  if (!profile.coach_consent_at) {
    const { error: consentError } = await admin
      .from('profiles')
      .update({ coach_consent_at: new Date().toISOString() })
      .eq('id', userId);
    if (consentError) {
      console.error('Recording the coach consent failed', consentError);
      await giveBack(slot.run);
      return reply(500, { error: 'failed' });
    }
  }

  const job: Job = {
    userId,
    coachId,
    runId: slot.run,
    message: intro ? null : { text, attachments },
    timeZone: typeof body.timeZone === 'string' ? body.timeZone : null,
    language,
  };
  // Cancelling (the app went away) stops the model too.
  return eventStream<Event>(
    (send, signal) => answer(job, send, signal),
    async (error, send, aborted) => {
      if (!aborted) console.error('The coach broke off', error);
      await finishRun(job.runId, 'failed');
      send({ type: 'error', error: 'failed' });
    },
  );
});
