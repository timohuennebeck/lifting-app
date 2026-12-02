import { postFunction, refusalOf } from '@/shared/data/edge-functions';
import { supabase } from '@/shared/data/supabase';
import { readServerEvents } from '@/shared/lib/server-events';

/** Why a coach didn't answer; each has its own message in coaches.json (errors). */
export type CoachesFailure =
  | 'offline'
  | 'limitDaily'
  | 'limitMonthly'
  | 'failed'
  | 'refused'
  | 'tooYoung'
  | 'notPro'
  /** A photo couldn't be uploaded. */
  | 'photo'
  /** The coach isn't on the server: deleted elsewhere, or made a moment ago and not uploaded. */
  | 'coachGone';

/** The function's error codes that have their own message. */
const REFUSALS: Record<string, CoachesFailure> = {
  too_young: 'tooYoung',
  not_pro: 'notPro',
  coach_not_found: 'coachGone',
};

export class CoachesError extends Error {
  constructor(
    readonly reason: CoachesFailure,
    /** With a limit: how many messages it allows, and when the next is possible again (ISO). */
    readonly limit: { count: number; retryAt: string } | null = null,
  ) {
    super(`The coach did not answer: ${reason}`);
  }
}

/** What coaches-chat streams while a coach answers (Event in supabase/functions/coaches-chat). */
export type ThreadEvent =
  /** First: the ids the saved messages get; no question id for a coach's first message. */
  | { type: 'start'; questionId: string | null; answerId: string }
  | { type: 'text'; text: string }
  /** The text so far wasn't the answer: drop it. */
  | { type: 'reset' };

export interface ThreadRequest {
  coachId: string;
  /** The coach's first message, in a chat without one; then no message goes along. */
  intro?: boolean;
  message?: string;
  /** The photos' paths in the coach-photos bucket, uploaded before. */
  attachments?: string[];
  language: string;
  timeZone: string;
}

interface ErrorBody {
  error?: string;
  limit?: string;
  count?: number;
  retryAt?: string;
}

/** The function's refusals before it answers, by its error code. */
function failureOf(status: number, body: ErrorBody) {
  if (status === 429 && body.error === 'limit' && body.count && body.retryAt) {
    return new CoachesError(body.limit === 'monthly' ? 'limitMonthly' : 'limitDaily', {
      count: body.count,
      retryAt: body.retryAt,
    });
  }
  return new CoachesError(REFUSALS[body.error ?? ''] ?? 'failed');
}

/**
 * Asks the coaches-chat Edge Function, which streams the answer as server-sent events; `onEvent`
 * gets each. Resolves "saved" once the answer is saved, or "exists" when a first message was
 * asked for and the coach has written already. Throws a CoachesError with the reason when there
 * is no answer, also when the stream breaks off; once `signal` stops it, the error doesn't matter.
 */
export async function streamReply(
  input: ThreadRequest,
  onEvent: (event: ThreadEvent) => void,
  signal: AbortSignal,
) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new CoachesError('failed');
  const response = await postFunction('coaches-chat', input, {
    signal,
    token: data.session.access_token,
    offline: () => new CoachesError('offline'),
  });
  if (!response.ok || !response.body) {
    const body = await refusalOf<ErrorBody>('coaches-chat', response);
    if (response.status === 409 && body.error === 'exists') return 'exists';
    throw failureOf(response.status, body);
  }

  const done = await readServerEvents<
    ThreadEvent | { type: 'done' } | { type: 'error'; error: string }
  >(
    response.body,
    (event) => {
      if (event.type === 'done') return true;
      if (event.type === 'error') {
        throw new CoachesError(event.error === 'refused' ? 'refused' : 'failed');
      }
      onEvent(event);
    },
    (error) => {
      if (!signal.aborted) console.warn('coaches-chat broke off', error);
      throw new CoachesError('offline');
    },
  );
  // Ended without "done": the function stopped halfway.
  if (!done) throw new CoachesError('failed');
  return 'saved';
}
