import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { allowPush, canAskForPush } from '@/shared/data/push-token';
import { QueryFocus } from '@/shared/data/query-focus';
import { useAppLanguage } from '@/shared/hooks/use-app-language';
import { useNow } from '@/shared/hooks/use-now';
import { useVoiceInput, withSpoken } from '@/shared/hooks/use-voice-input';
import { MINUTE_MS } from '@/shared/lib/date';
import { DOT_MESSAGE_MAX } from '@/shared/lib/limits';
import { track } from '@/shared/lib/posthog';
import { timeZone } from '@/shared/lib/time-zone';
import { useUserId } from '@/shared/stores/session-store';
import { afterSheetClose } from '@/shared/ui/sheet';

import { PushSheet } from '../components/push-sheet';
import { ThreadView } from '../components/thread-view';
import { photoPath } from '../data/dot-photos';
import { useDotThread } from '../data/dot-thread';
import { useDot } from '../data/dots';
import { useDotPhotoDraft } from '../hooks/use-dot-photo-draft';
import { DotsError } from '../lib/dots-client';
import { showDotsError } from '../lib/dots-errors';
import { markDotSeen, useDotSeenStore } from '../stores/seen-store';
import {
  clearTurn,
  isAnswering,
  send,
  startIntro,
  stopAnswer,
  useThreadStore,
} from '../stores/thread-store';

const back = () => (router.canGoBack() ? router.back() : router.replace('/dots'));

/**
 * A dot's chat. A new dot writes first; the user answers with text, voice or photos, and the
 * turn on its way shows below the saved chat until its saved copy has synced in. Opened by the
 * Action button (`voice=1`) it starts recording; right after the dot was made (`created=1`) it
 * asks whether the dot may send notifications.
 */
export function DotThreadScreen() {
  const { t } = useTranslation('dots');
  const language = useAppLanguage();
  const userId = useUserId();
  const params = useLocalSearchParams<{ id: string; voice?: string; created?: string }>();
  const dotId = params.id;
  const { data: dot } = useDot(dotId);
  const { data: saved } = useDotThread(dotId);
  const messages = saved ?? [];
  const turn = useThreadStore((s) => s.pending[dotId]);
  const [draft, setDraft] = useState('');
  const photos = useDotPhotoDraft();
  const voice = useVoiceInput('coach', (said) =>
    setDraft((current) => withSpoken(current, said, DOT_MESSAGE_MAX)),
  );
  const [pushOpen, setPushOpen] = useState(false);
  // Re-render each minute so "just now" ages.
  const now = useNow(MINUTE_MS);
  const focused = useIsFocused();
  const answering = isAnswering(turn);

  // The turn stays on screen until its saved answer has synced in.
  const synced = !!turn?.answerId && messages.some((m) => m.id === turn.answerId);
  useEffect(() => {
    if (synced) clearTurn(dotId);
  }, [synced, dotId]);
  const pending = turn !== undefined && !synced ? turn : null;

  // Deleted, here or on another device: back to the tab.
  const gone = dot === null;
  useEffect(() => {
    if (gone && focused) back();
  }, [gone, focused]);

  // An empty chat: the dot writes first.
  const silent = !!dot && saved?.length === 0 && !turn;
  useEffect(() => {
    if (silent && focused) startIntro({ dotId, language, timeZone: timeZone() });
  }, [silent, focused, dotId, language]);

  // Only what arrives while the chat is on screen counts as read, and stays without a banner.
  const lastDotAt = messages.findLast((m) => m.type === 'dot')?.createdAt;
  useEffect(() => {
    if (focused && lastDotAt) markDotSeen(dotId, lastDotAt);
  }, [focused, lastDotAt, dotId]);
  useEffect(() => {
    if (!focused) return;
    useDotSeenStore.setState({ openDotId: dotId });
    return () => {
      useDotSeenStore.setState({ openDotId: null });
    };
  }, [focused, dotId]);

  // From the Action button: the recording starts with the chat.
  const startVoice = useEffectEvent(() => void voice.start());
  const wantsVoice = params.voice === '1';
  useEffect(() => {
    if (wantsVoice) startVoice();
  }, [wantsVoice]);

  // A dot just made: ask for notifications, unless the system was asked before.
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
        (is_granted) => track('dots:push_permission', { is_granted }),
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
      dotId,
      message: {
        text: message,
        photos: attached.map((p) => ({ path: photoPath(userId, dotId, p.id), uri: p.uri })),
      },
      language,
      timeZone: timeZone(),
    });
    if (result === 'answered') photos.reset();
    // Without an answer the message goes back into the field; its photos are still attached.
    if (result === 'stopped' || result === 'busy') setDraft(message);
    if (result instanceof DotsError) {
      setDraft(message);
      showDotsError(result, t, () => void submit(message));
    }
  };

  if (!dot) return null;
  return (
    <QueryFocus>
      <ThreadView
        dot={dot}
        messages={messages}
        pending={pending}
        now={now}
        onBack={back}
        onOpenRoutines={() => router.push(`/dots/${dotId}/routines`)}
        onOpenEdit={() => router.push(`/dots/${dotId}/edit`)}
        onOpenPhoto={(path) => router.push({ pathname: '/dots/photo', params: { path } })}
        composer={{
          value: draft,
          onChangeText: setDraft,
          onSend: () => void submit(draft),
          answering,
          onStop: () => stopAnswer(dotId),
          draft: photos,
          voice,
        }}
      />
      <PushSheet
        dotName={dot.name}
        visible={pushOpen}
        onAllow={allowNotifications}
        onClose={() => setPushOpen(false)}
      />
    </QueryFocus>
  );
}
