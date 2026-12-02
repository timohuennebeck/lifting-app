import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { allowPush, canAskForPush } from '@/shared/data/push-token';
import { QueryFocus } from '@/shared/data/query-focus';
import { useAppLanguage } from '@/shared/hooks/use-app-language';
import { useNow } from '@/shared/hooks/use-now';
import { useVoiceInput, withSpoken } from '@/shared/hooks/use-voice-input';
import { MINUTE_MS } from '@/shared/lib/date';
import { COACH_THREAD_MESSAGE_MAX } from '@/shared/lib/limits';
import { track } from '@/shared/lib/posthog';
import { timeZone } from '@/shared/lib/time-zone';
import { useUserId } from '@/shared/stores/session-store';
import { afterSheetClose } from '@/shared/ui/sheet';

import { PushSheet } from '../components/push-sheet';
import { ThreadView } from '../components/thread-view';
import { photoPath } from '../data/coach-photos';
import { useCoachThread } from '../data/coach-thread';
import { useCoach } from '../data/coaches';
import { useCoachPhotoDraft } from '../hooks/use-coach-photo-draft';
import { CoachesError } from '../lib/coaches-client';
import { showCoachesError } from '../lib/coaches-errors';
import { markCoachSeen, useCoachSeenStore } from '../stores/seen-store';
import {
  clearTurn,
  isAnswering,
  send,
  startIntro,
  stopAnswer,
  useThreadStore,
} from '../stores/thread-store';

const back = () => (router.canGoBack() ? router.back() : router.replace('/coaches'));

/**
 * A coach's chat. A new coach writes first; the user answers with text, voice or photos, and the
 * turn on its way shows below the saved chat until its saved copy has synced in. Opened by the
 * Action button (`voice=1`) it starts recording; right after the coach was made (`created=1`) it
 * asks whether the coach may send notifications.
 */
export function CoachThreadScreen() {
  const { t } = useTranslation('coaches');
  const language = useAppLanguage();
  const userId = useUserId();
  const params = useLocalSearchParams<{ id: string; voice?: string; created?: string }>();
  const coachId = params.id;
  const { data: coach } = useCoach(coachId);
  const { data: saved } = useCoachThread(coachId);
  const messages = saved ?? [];
  const turn = useThreadStore((s) => s.pending[coachId]);
  const [draft, setDraft] = useState('');
  const photos = useCoachPhotoDraft();
  const voice = useVoiceInput('coach', (said) =>
    setDraft((current) => withSpoken(current, said, COACH_THREAD_MESSAGE_MAX)),
  );
  const [pushOpen, setPushOpen] = useState(false);
  // Re-render each minute so "just now" ages.
  const now = useNow(MINUTE_MS);
  const focused = useIsFocused();
  const answering = isAnswering(turn);

  // The turn stays on screen until its saved answer has synced in.
  const synced = !!turn?.answerId && messages.some((m) => m.id === turn.answerId);
  useEffect(() => {
    if (synced) clearTurn(coachId);
  }, [synced, coachId]);
  const pending = turn !== undefined && !synced ? turn : null;

  // Deleted, here or on another device: back to the tab.
  const gone = coach === null;
  useEffect(() => {
    if (gone && focused) back();
  }, [gone, focused]);

  // An empty chat: the coach writes first.
  const silent = !!coach && saved?.length === 0 && !turn;
  useEffect(() => {
    if (silent && focused) startIntro({ coachId, language, timeZone: timeZone() });
  }, [silent, focused, coachId, language]);

  // Only what arrives while the chat is on screen counts as read, and stays without a banner.
  const lastCoachAt = messages.findLast((m) => m.type === 'coach')?.createdAt;
  useEffect(() => {
    if (focused && lastCoachAt) markCoachSeen(coachId, lastCoachAt);
  }, [focused, lastCoachAt, coachId]);
  useEffect(() => {
    if (!focused) return;
    useCoachSeenStore.setState({ openCoachId: coachId });
    return () => {
      useCoachSeenStore.setState({ openCoachId: null });
    };
  }, [focused, coachId]);

  // From the Action button: the recording starts with the chat.
  const startVoice = useEffectEvent(() => void voice.start());
  const wantsVoice = params.voice === '1';
  useEffect(() => {
    if (wantsVoice) startVoice();
  }, [wantsVoice]);

  // A coach just made: ask for notifications, unless the system was asked before.
  const justMade = params.created === '1';
  useEffect(() => {
    if (!justMade) return;
    let current = true;
    void canAskForPush().then((ask) => {
      if (ask && current) setPushOpen(true);
    });
    return () => {
      current = false;
    };
  }, [justMade]);

  function allowNotifications() {
    setPushOpen(false);
    // The system's question once the sheet has gone.
    afterSheetClose(() => {
      void allowPush().then(
        (is_granted) => track('coaches:push_permission', { is_granted }),
        (error: unknown) => console.warn('Asking for notifications failed', error),
      );
    });
  }

  const submit = async (text: string) => {
    const message = text.trim();
    const attached = photos.photos;
    if ((!message && !attached.length) || answering || photos.preparing || !userId) return;
    setDraft('');
    const result = await send({
      coachId,
      message: {
        text: message,
        photos: attached.map((p) => ({ path: photoPath(userId, coachId, p.id), uri: p.uri })),
      },
      language,
      timeZone: timeZone(),
    });
    if (result === 'answered') photos.reset();
    // Without an answer the message goes back into the field; its photos are still attached.
    if (result === 'stopped' || result === 'busy') setDraft(message);
    if (result instanceof CoachesError) {
      setDraft(message);
      showCoachesError(result, t, () => void submit(message));
    }
  };

  if (!coach) return null;
  return (
    <QueryFocus>
      <ThreadView
        coach={coach}
        messages={messages}
        pending={pending}
        now={now}
        onBack={back}
        onOpenRoutines={() => router.push(`/coaches/${coachId}/routines`)}
        onOpenEdit={() => router.push(`/coaches/${coachId}/edit`)}
        onOpenPhoto={(path) => router.push({ pathname: '/coaches/photo', params: { path } })}
        composer={{
          value: draft,
          onChangeText: setDraft,
          onSend: () => void submit(draft),
          answering,
          onStop: () => stopAnswer(coachId),
          draft: photos,
          voice,
        }}
      />
      <PushSheet
        coach={coach}
        visible={pushOpen}
        onAllow={allowNotifications}
        onClose={() => setPushOpen(false)}
      />
    </QueryFocus>
  );
}
