import { create } from 'zustand';

import { db } from '@/shared/data/powersync/database';
import { uploadsDone } from '@/shared/data/powersync/upload-queue';
import { track } from '@/shared/lib/posthog';

import { sendPhoto } from '../data/dot-photos';
import { DotsError, streamReply, type ThreadEvent } from '../lib/dots-client';

/** How long a message waits for changes still on their way to the server (a dot just made). */
const UPLOAD_WAIT_MS = 5000;
/** A first message that failed is asked for again after this long at the earliest. */
const INTRO_RETRY_MS = 20_000;

export interface PendingPhoto {
  /** Its path in the bucket, which the saved message keeps. */
  path: string;
  /** The compressed file on the device. */
  uri: string;
}

/** What a dot is answering, shown in its chat until the saved messages have synced. */
export interface PendingTurn {
  /** null: the dot's first message. */
  message: { text: string; photos: PendingPhoto[] } | null;
  questionId: string | null;
  answerId: string | null;
  text: string;
  /** The answer is complete and saved. */
  done: boolean;
}

interface ThreadState {
  /** By dot: each dot answers one message at a time. */
  pending: Record<string, PendingTurn>;
}

export const useThreadStore = create<ThreadState>()(() => ({ pending: {} }));

/** Stops the answers in flight, by dot. */
const controllers = new Map<string, AbortController>();
/** When each dot's first message was last asked for. */
const introAsked = new Map<string, number>();

function update(dotId: string, patch: Partial<PendingTurn>) {
  useThreadStore.setState((s) => {
    const turn = s.pending[dotId];
    return turn ? { pending: { ...s.pending, [dotId]: { ...turn, ...patch } } } : s;
  });
}

/** Takes a dot's turn off the screen: it failed, or its saved messages are here. */
export function clearTurn(dotId: string) {
  useThreadStore.setState((s) => {
    if (!s.pending[dotId]) return s;
    const { [dotId]: _gone, ...rest } = s.pending;
    return { pending: rest };
  });
}

/** One streamed event into the dot's turn. */
function apply(dotId: string, event: ThreadEvent) {
  const turn = useThreadStore.getState().pending[dotId];
  if (!turn) return;
  if (event.type === 'start') {
    update(dotId, { questionId: event.questionId, answerId: event.answerId });
  } else if (event.type === 'text') {
    update(dotId, { text: turn.text + event.text });
  } else {
    update(dotId, { text: '' });
  }
}

export interface ThreadInput {
  dotId: string;
  /** null: the dot's first message. */
  message: { text: string; photos: PendingPhoto[] } | null;
  language: string;
  timeZone: string;
}

/**
 * Sends a message to a dot (or asks for its first one) and streams the answer into its turn.
 * Resolves with what happened: a DotsError when there is no answer. Nothing is saved then.
 */
export async function send(input: ThreadInput) {
  const { dotId, message } = input;
  const { pending } = useThreadStore.getState();
  if (pending[dotId] && !pending[dotId].done) return 'busy';
  const stop = new AbortController();
  controllers.set(dotId, stop);
  useThreadStore.setState((s) => ({
    pending: {
      ...s.pending,
      [dotId]: { message, questionId: null, answerId: null, text: '', done: false },
    },
  }));
  const kind = message ? 'chat' : 'intro';
  const photo_count = message?.photos.length ?? 0;
  const startedAt = Date.now();
  track('dots:message_submit', { kind, photo_count });
  try {
    if (message?.photos.length) {
      await Promise.all(message.photos.map((photo) => sendPhoto(photo.path, photo.uri))).catch(
        (error: unknown) => {
          console.warn('Uploading a dot photo failed', error);
          throw new DotsError(db.currentStatus.connected ? 'photo' : 'offline');
        },
      );
    }
    // A dot just made, or a workout just logged, should be on the server for the answer.
    if (db.currentStatus.connected) await uploadsDone(UPLOAD_WAIT_MS);
    if (stop.signal.aborted) throw new DotsError('failed');
    const result = await streamReply(
      {
        dotId,
        intro: !message,
        message: message?.text,
        attachments: message?.photos.map((photo) => photo.path),
        language: input.language,
        timeZone: input.timeZone,
      },
      (event) => apply(dotId, event),
      stop.signal,
    );
    // The dot wrote before (on another device): the chat syncs in.
    if (result === 'exists') clearTurn(dotId);
    else update(dotId, { done: true });
    track('dots:answer_complete', { kind, duration_ms: Date.now() - startedAt });
    return 'answered';
  } catch (error) {
    clearTurn(dotId);
    const is_cancelled = stop.signal.aborted;
    const failure = error instanceof DotsError ? error : new DotsError('failed');
    track('dots:answer_fail', {
      kind,
      error_code: is_cancelled ? 'stopped' : failure.reason,
      is_cancelled,
    });
    if (is_cancelled) return 'stopped';
    return failure;
  } finally {
    if (controllers.get(dotId) === stop) controllers.delete(dotId);
  }
}

/**
 * Asks for a new dot's first message, once in a while: an empty chat calls this each time it
 * is shown, and a failure (offline, the dot not uploaded yet) shows nothing.
 */
export function startIntro(input: Omit<ThreadInput, 'message'>) {
  const asked = introAsked.get(input.dotId);
  if (asked && Date.now() - asked < INTRO_RETRY_MS) return;
  introAsked.set(input.dotId, Date.now());
  void send({ ...input, message: null });
}

export const stopAnswer = (dotId: string) => controllers.get(dotId)?.abort();

/** Whether a dot's answer is still coming in. */
export const isAnswering = (turn: PendingTurn | undefined): turn is PendingTurn =>
  !!turn && !turn.done;

/** A deleted dot: an answer still coming for it stops. */
export function forgetDot(dotId: string) {
  stopAnswer(dotId);
  clearTurn(dotId);
  introAsked.delete(dotId);
}

/** Signing out: the answers in flight stop. */
export function resetThreads() {
  for (const stop of controllers.values()) stop.abort();
  introAsked.clear();
  useThreadStore.setState({ pending: {} });
}
