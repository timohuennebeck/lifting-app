import { postFunction, refusalOf } from '@/shared/data/edge-functions';
import { supabase } from '@/shared/data/supabase';
import { readServerEvents } from '@/shared/lib/server-events';

/** Why a dot didn't answer; each has its own message in dots.json (errors). */
export type DotsFailure =
  | 'offline'
  | 'limitDaily'
  | 'limitMonthly'
  | 'failed'
  | 'refused'
  | 'tooYoung'
  | 'notPro'
  /** A photo couldn't be uploaded. */
  | 'photo'
  /** The dot isn't on the server: deleted elsewhere, or made a moment ago and not uploaded. */
  | 'dotGone';

/** The function's error codes that have their own message. */
const REFUSALS: Record<string, DotsFailure> = {
  too_young: 'tooYoung',
  not_pro: 'notPro',
  dot_not_found: 'dotGone',
};

export class DotsError extends Error {
  constructor(
    readonly reason: DotsFailure,
    /** With a limit: how many messages it allows, and when the next is possible again (ISO). */
    readonly limit: { count: number; retryAt: string } | null = null,
  ) {
    super(`The dot did not answer: ${reason}`);
  }
}

/** What dots-chat streams while a dot answers (Event in supabase/functions/dots-chat). */
export type ThreadEvent =
  /** First: the ids the saved messages get; no question id for a dot's first message. */
  | { type: 'start'; questionId: string | null; answerId: string }
  | { type: 'text'; text: string }
  /** The text so far wasn't the answer: drop it. */
  | { type: 'reset' };

export interface ThreadRequest {
  dotId: string;
  /** The dot's first message, in a chat without one; then no message goes along. */
  intro?: boolean;
  message?: string;
  /** The photos' paths in the dot-photos bucket, uploaded before. */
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
    return new DotsError(body.limit === 'monthly' ? 'limitMonthly' : 'limitDaily', {
      count: body.count,
      retryAt: body.retryAt,
    });
  }
  return new DotsError(REFUSALS[body.error ?? ''] ?? 'failed');
}

/** The function gives up on an answer after 60 s; a call still open after this has hung. */
const DEADLINE_MS = 90_000;

/**
 * Asks the dots-chat Edge Function, which streams the answer as server-sent events; `onEvent`
 * gets each. Resolves "saved" once the answer is saved, or "exists" when a first message was
 * asked for and the dot has written already. Throws a DotsError with the reason when there
 * is no answer, also when the stream breaks off or hangs; once `signal` stops it, the error
 * doesn't matter.
 */
export function streamReply(
  input: ThreadRequest,
  onEvent: (event: ThreadEvent) => void,
  signal: AbortSignal,
) {
  const call = new AbortController();
  const stop = () => call.abort();
  signal.addEventListener('abort', stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hung = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      console.warn(`dots-chat gave no answer within ${DEADLINE_MS / 1000} s`);
      reject(new DotsError('failed'));
      call.abort();
    }, DEADLINE_MS);
  });
  // Whichever comes first: the answer, a failure, or the deadline.
  return Promise.race([ask(input, onEvent, call.signal), hung]).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  });
}

async function ask(
  input: ThreadRequest,
  onEvent: (event: ThreadEvent) => void,
  signal: AbortSignal,
) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new DotsError('failed');
  const response = await postFunction('dots-chat', input, {
    signal,
    token: data.session.access_token,
    offline: () => new DotsError('offline'),
  });
  if (!response.ok || !response.body) {
    const body = await refusalOf<ErrorBody>('dots-chat', response);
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
        throw new DotsError(event.error === 'refused' ? 'refused' : 'failed');
      }
      onEvent(event);
    },
    (error) => {
      if (!signal.aborted) console.warn('dots-chat broke off', error);
      throw new DotsError('offline');
    },
  );
  // Ended without "done": the function stopped halfway.
  if (!done) throw new DotsError('failed');
  return 'saved';
}
