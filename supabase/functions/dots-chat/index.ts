// A message to one of the user's dots (README, "Dots"), or a new dot's first message
// (`intro`). The function checks the user (signed in, 16+, Pro, limits), lets the dot answer
// and streams the answer back as server-sent events. Only a complete answer is saved, with the
// user's message and everything the dot did (dots/run.ts); PowerSync brings it to the app.
import { COACH_MIN_AGE, hasPro, isOldEnough } from '../_shared/account.ts';
import type { DotStreamEvent } from '../_shared/dots/chat.ts';
import { finishRun, giveBack, runDotTurn } from '../_shared/dots/run.ts';
import { admin, envLimit, isUuid, refuseAiRequest, reply, requestUser } from '../_shared/common.ts';
import { eventStream } from '../_shared/event-stream.ts';
import { DOT_PHOTOS_MAX, DOT_MESSAGE_MAX } from '../_shared/limits.ts';
import { MODELS } from '../_shared/models.ts';
import { type AppLanguage, isAppLanguage } from '../_shared/plan-events.ts';

/** Messages per user in 24 hours and in 30 days, over all dots; logging a day's food takes many. */
const DAILY_LIMIT = envLimit('DOTS_DAILY_LIMIT', 60);
const MONTHLY_LIMIT = envLimit('DOTS_MONTHLY_LIMIT', 1000);
const TIMEOUT_MS = 60_000;
/** A first message being written this recently is still on its way. */
const INTRO_PENDING_MS = 2 * 60_000;
const PHOTO_NAME = /^[A-Za-z0-9_-]{1,64}\.jpg$/;

/** What the app streams back. */
type Event =
  | DotStreamEvent
  /** First: the ids the saved messages will have, so the app can swap them in. */
  | { type: 'start'; questionId: string | null; answerId: string }
  /** The answer is complete and saved. */
  | { type: 'done' }
  | { type: 'error'; error: 'failed' | 'refused' };

interface Job {
  userId: string;
  dotId: string;
  runId: string;
  /** null: the dot's first message. */
  message: { text: string; attachments: string[] } | null;
  timeZone: string | null;
  language: AppLanguage;
}

/** The photos' bucket paths, which the app uploaded under "<user id>/<dot id>/"; null if not. */
function photoPaths(value: unknown, userId: string, dotId: string) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > DOT_PHOTOS_MAX) return null;
  const prefix = `${userId}/${dotId}/`;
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
  const result = await runDotTurn({
    kind: job.message ? 'chat' : 'intro',
    runId: job.runId,
    userId: job.userId,
    dotId: job.dotId,
    questionId,
    answerId,
    timeZone: job.timeZone,
    language: job.language,
    message: job.message ?? undefined,
    model: MODELS.dots,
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
  const dotId = body.dotId;
  const intro = body.intro === true;
  const text = typeof body.message === 'string' ? body.message.trim() : '';
  const language = body.language;
  if (!isUuid(dotId) || !isAppLanguage(language)) return reply(400, { error: 'bad_request' });
  const attachments = intro ? [] : photoPaths(body.attachments, userId, dotId);
  if (
    !attachments ||
    text.length > DOT_MESSAGE_MAX ||
    (intro ? text !== '' : !text && !attachments.length)
  ) {
    return reply(400, { error: 'bad_request' });
  }

  // Started together; the answers are checked in order (age, Pro, dot).
  const pro = hasPro(userId);
  const [{ data: profile }, dot] = await Promise.all([
    admin
      .from('profiles')
      .select('birth_date, coach_consent_at')
      .eq('id', userId)
      .maybeSingle<{ birth_date: string | null; coach_consent_at: string | null }>(),
    admin.from('dots').select('id').eq('id', dotId).eq('user_id', userId).maybeSingle(),
  ]);
  if (!profile || !isOldEnough(profile.birth_date, COACH_MIN_AGE)) {
    return reply(403, { error: 'too_young' });
  }
  if (!(await pro)) return reply(403, { error: 'not_pro' });
  if (!dot.data) return reply(404, { error: 'dot_not_found' });

  // A first message is the dot's doing, not the user's: without consent (withdrawn) it stays
  // unwritten until the user writes, which gives it again.
  if (intro && !profile.coach_consent_at) return reply(403, { error: 'no_consent' });
  if (intro) {
    // Once per dot: not when it has written already or is writing right now.
    const [written, writing] = await Promise.all([
      admin.from('dot_messages').select('id').eq('dot_id', dotId).limit(1),
      admin
        .from('dot_runs')
        .select('id')
        .eq('dot_id', dotId)
        .eq('status', 'pending')
        .gt('created_at', new Date(Date.now() - INTRO_PENDING_MS).toISOString())
        .limit(1),
    ]);
    if (written.data?.length || writing.data?.length) return reply(409, { error: 'exists' });
  }

  const { data: slot, error } = await admin.rpc('start_dot_run', {
    p_user_id: userId,
    p_dot_id: dotId,
    p_kind: intro ? 'intro' : 'chat',
    p_daily_limit: DAILY_LIMIT,
    p_monthly_limit: MONTHLY_LIMIT,
  });
  if (error || !slot) {
    console.error('Starting the dot run failed', error);
    return reply(500, { error: 'failed' });
  }
  if (slot.limit) {
    const count = slot.limit === 'daily' ? DAILY_LIMIT : MONTHLY_LIMIT;
    return reply(429, { error: 'limit', limit: slot.limit, count, retryAt: slot.retry_at });
  }

  // Writing to a dot is the consent, also after a withdrawal; recorded before any data goes
  // to OpenAI.
  if (!profile.coach_consent_at) {
    const { error: consentError } = await admin
      .from('profiles')
      .update({ coach_consent_at: new Date().toISOString() })
      .eq('id', userId);
    if (consentError) {
      console.error('Recording the dot consent failed', consentError);
      await giveBack(slot.run);
      return reply(500, { error: 'failed' });
    }
  }

  const job: Job = {
    userId,
    dotId,
    runId: slot.run,
    message: intro ? null : { text, attachments },
    timeZone: typeof body.timeZone === 'string' ? body.timeZone : null,
    language,
  };
  // Cancelling (the app went away) stops the model too.
  return eventStream<Event>(
    (send, signal) => answer(job, send, signal),
    async (error, send, aborted) => {
      if (!aborted) console.error('The dot broke off', error);
      await finishRun(job.runId, 'failed');
      send({ type: 'error', error: 'failed' });
    },
  );
});
