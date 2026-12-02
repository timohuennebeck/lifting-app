import { create } from 'zustand';

import { db } from '@/shared/data/powersync/database';
import { uploadsDone } from '@/shared/data/powersync/upload-queue';
import { track } from '@/shared/lib/posthog';

import { sendPhoto } from '../data/coach-photos';
import { CoachesError, streamReply, type ThreadEvent } from '../lib/coaches-client';

/** How long a message waits for changes still on their way to the server (a coach just made). */
const UPLOAD_WAIT_MS = 5000;
/** A first message that failed is asked for again after this long at the earliest. */
const INTRO_RETRY_MS = 20_000;

export interface PendingPhoto {
  /** Its path in the bucket, which the saved message keeps. */
  path: string;
  /** The compressed file on the device. */
  uri: string;
}

/** What a coach is answering, shown in its chat until the saved messages have synced. */
export interface PendingTurn {
  /** null: the coach's first message. */
  message: { text: string; photos: PendingPhoto[] } | null;
  questionId: string | null;
  answerId: string | null;
  text: string;
  /** The answer is complete and saved. */
  done: boolean;
}

interface ThreadState {
  /** By coach: each coach answers one message at a time. */
  pending: Record<string, PendingTurn>;
}

export const useThreadStore = create<ThreadState>()(() => ({ pending: {} }));

/** Stops the answers in flight, by coach. */
const controllers = new Map<string, AbortController>();
/** When each coach's first message was last asked for. */
const introAsked = new Map<string, number>();

function update(coachId: string, patch: Partial<PendingTurn>) {
  useThreadStore.setState((s) => {
    const turn = s.pending[coachId];
    return turn ? { pending: { ...s.pending, [coachId]: { ...turn, ...patch } } } : s;
  });
}

/** Takes a coach's turn off the screen: it failed, or its saved messages are here. */
export function clearTurn(coachId: string) {
  useThreadStore.setState((s) => {
    if (!s.pending[coachId]) return s;
    const { [coachId]: _gone, ...rest } = s.pending;
    return { pending: rest };
  });
}

/** One streamed event into the coach's turn. */
function apply(coachId: string, event: ThreadEvent) {
  const turn = useThreadStore.getState().pending[coachId];
  if (!turn) return;
  if (event.type === 'start') {
    update(coachId, { questionId: event.questionId, answerId: event.answerId });
  } else if (event.type === 'text') {
    update(coachId, { text: turn.text + event.text });
  } else {
    update(coachId, { text: '' });
  }
}

export interface ThreadInput {
  coachId: string;
  /** null: the coach's first message. */
  message: { text: string; photos: PendingPhoto[] } | null;
  language: string;
  timeZone: string;
}

/**
 * Sends a message to a coach (or asks for its first one) and streams the answer into its turn.
 * Resolves with what happened: a CoachesError when there is no answer. Nothing is saved then.
 */
export async function send(input: ThreadInput) {
  const { coachId, message } = input;
  const { pending } = useThreadStore.getState();
  if (pending[coachId] && !pending[coachId].done) return 'busy';
  const stop = new AbortController();
  controllers.set(coachId, stop);
  useThreadStore.setState((s) => ({
    pending: {
      ...s.pending,
      [coachId]: { message, questionId: null, answerId: null, text: '', done: false },
    },
  }));
  const kind = message ? 'chat' : 'intro';
  const photo_count = message?.photos.length ?? 0;
  const startedAt = Date.now();
  track('coaches:message_submit', { kind, photo_count });
  try {
    if (message?.photos.length) {
      await Promise.all(message.photos.map((photo) => sendPhoto(photo.path, photo.uri))).catch(
        (error: unknown) => {
          console.warn('Uploading a coach photo failed', error);
          throw new CoachesError(db.currentStatus.connected ? 'photo' : 'offline');
        },
      );
    }
    // A coach just made, or a workout just logged, should be on the server for the answer.
    if (db.currentStatus.connected) await uploadsDone(UPLOAD_WAIT_MS);
    if (stop.signal.aborted) throw new CoachesError('failed');
    const result = await streamReply(
      {
        coachId,
        intro: !message,
        message: message?.text,
        attachments: message?.photos.map((photo) => photo.path),
        language: input.language,
        timeZone: input.timeZone,
      },
      (event) => apply(coachId, event),
      stop.signal,
    );
    // The coach wrote before (on another device): the chat syncs in.
    if (result === 'exists') clearTurn(coachId);
    else update(coachId, { done: true });
    track('coaches:answer_complete', { kind, duration_ms: Date.now() - startedAt });
    return 'answered';
  } catch (error) {
    clearTurn(coachId);
    const is_cancelled = stop.signal.aborted;
    const failure = error instanceof CoachesError ? error : new CoachesError('failed');
    track('coaches:answer_fail', {
      kind,
      error_code: is_cancelled ? 'stopped' : failure.reason,
      is_cancelled,
    });
    if (is_cancelled) return 'stopped';
    return failure;
  } finally {
    if (controllers.get(coachId) === stop) controllers.delete(coachId);
  }
}

/**
 * Asks for a new coach's first message, once in a while: an empty chat calls this each time it
 * is shown, and a failure (offline, the coach not uploaded yet) shows nothing.
 */
export function startIntro(input: Omit<ThreadInput, 'message'>) {
  const asked = introAsked.get(input.coachId);
  if (asked && Date.now() - asked < INTRO_RETRY_MS) return;
  introAsked.set(input.coachId, Date.now());
  void send({ ...input, message: null });
}

export const stopAnswer = (coachId: string) => controllers.get(coachId)?.abort();

/** Whether a coach's answer is still coming in. */
export const isAnswering = (turn: PendingTurn | undefined): turn is PendingTurn =>
  !!turn && !turn.done;

/** A deleted coach: an answer still coming for it stops. */
export function forgetCoach(coachId: string) {
  stopAnswer(coachId);
  clearTurn(coachId);
  introAsked.delete(coachId);
}

/** Signing out: the answers in flight stop. */
export function resetThreads() {
  for (const stop of controllers.values()) stop.abort();
  introAsked.clear();
  useThreadStore.setState({ pending: {} });
}
