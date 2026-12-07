import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { KeyboardChatScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import type Animated from 'react-native-reanimated';

import { AnswerText, QuestionBubble } from '@/shared/components/answer-text';
import { DayDivider, SystemLine } from '@/shared/components/chat-event';
import { useFooterInset } from '@/shared/hooks/use-footer-inset';
import { FlashText } from '@/shared/ui/flash-text';
import { Gradient } from '@/shared/ui/gradient';
import { IconButton } from '@/shared/ui/icon-button';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { Screen } from '@/shared/ui/screen';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { Text } from '@/shared/ui/text';

import type { ThreadMessage } from '../data/dot-thread';
import type { Dot } from '../data/dots';
import { useThreadFormat } from '../hooks/use-thread-format';
import type { Block } from '../lib/blocks';
import { DOT_COLORS } from '../lib/looks';
import { threadRows } from '../lib/thread-rows';
import type { PendingTurn } from '../stores/thread-store';
import { DotFace } from './dot-face';
import { FoodBlock } from './food-blocks';
import { ThreadComposer, type ThreadComposerProps } from './thread-composer';
import { ThreadEvent } from './thread-event';
import { ThreadPhotos } from './thread-photos';

/** How far under the header the chat fades out, and where its first row starts at rest. */
const FADE = 28;
/** One flash across "… schreibt". */
const TYPING_FLASH_MS = 1600;

interface UserMessageProps {
  text: string;
  photos: string[];
  /** The dot's colour, which the user's bubbles take on. */
  color: string;
  onOpenPhoto: (path: string) => void;
}

/** What the user sent, on the right: the photos above the text's bubble. */
function UserMessage({ text, photos, color, onOpenPhoto }: UserMessageProps) {
  return (
    <View className="items-end gap-1.5">
      {photos.length ? <ThreadPhotos paths={photos} onOpen={onOpenPhoto} /> : null}
      {text ? <QuestionBubble text={text} color={color} /> : null}
    </View>
  );
}

/**
 * A dot's message: its text, with a day's entries above it and what is left of the day or its
 * recap below.
 */
function DotMessage({ text, blocks }: { text: string; blocks: Block[] }) {
  const entries = blocks.filter((block) => block.type === 'entries');
  const rest = blocks.filter((block) => block.type !== 'entries');
  return (
    <View className="gap-3.5">
      {entries.map((block, i) => (
        <FoodBlock key={`entries-${i}`} block={block} />
      ))}
      <AnswerText text={text} />
      {rest.map((block) => (
        <FoodBlock key={block.type} block={block} />
      ))}
    </View>
  );
}

export interface ThreadViewProps {
  dot: Dot;
  /** The saved chat, oldest first. */
  messages: ThreadMessage[];
  /** The turn on its way: the user's message, that the dot writes, then its text. */
  pending: PendingTurn | null;
  /** For "today" and "just now". */
  now: number;
  onBack: () => void;
  onOpenRoutines: () => void;
  onOpenEdit: () => void;
  onOpenPhoto: (path: string) => void;
  composer: Omit<ThreadComposerProps, 'dotName' | 'asksForFood'>;
}

/**
 * A dot's chat (designs "Left-Inline", "Routine-Chat"): the user's messages right in the dot's
 * colour, its text left without its face, lines for what it did, and the field below. The header shows who
 * answers; a tap there edits the dot, the alarm clock opens its routines.
 */
export function ThreadView({
  dot,
  messages,
  pending,
  now,
  onBack,
  onOpenRoutines,
  onOpenEdit,
  onOpenPhoto,
  composer,
}: ThreadViewProps) {
  const { t } = useTranslation('dots');
  const format = useThreadFormat();
  const footerInset = useFooterInset();
  const bubble = DOT_COLORS[dot.color];
  const scrollRef = useRef<Animated.ScrollView>(null);
  const positioned = useRef(false);
  const keyboardOffset = footerInset - 8;
  const today = new Date(now);

  const rows = threadRows(messages).map((row) => {
    if (row.type === 'divider') {
      return <DayDivider key={row.key} label={format.divider(row.at, today, row.withTime)} first />;
    }
    const { message } = row;
    switch (message.type) {
      case 'user':
        return (
          <UserMessage
            key={row.key}
            text={message.text}
            photos={message.photos}
            color={bubble}
            onOpenPhoto={onOpenPhoto}
          />
        );
      case 'dot':
        return <DotMessage key={row.key} text={message.text} blocks={message.blocks} />;
      case 'event':
        return <ThreadEvent key={row.key} event={message.event} />;
    }
  });
  // In the same list under the ids they are saved with, so the synced copies take their place.
  if (pending) {
    if (pending.message) {
      rows.push(
        <UserMessage
          key={pending.questionId ?? 'question'}
          text={pending.message.text}
          photos={pending.message.photos.map((photo) => photo.path)}
          color={bubble}
          onOpenPhoto={onOpenPhoto}
        />,
      );
    }
    rows.push(
      pending.text ? (
        <DotMessage key={pending.answerId ?? 'answer'} text={pending.text} blocks={[]} />
      ) : (
        <FlashText
          key="typing"
          text={t('chat.answering', { name: dot.name })}
          periodMs={TYPING_FLASH_MS}
          className="text-label leading-[22.5px]"
        />
      ),
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          onBack={onBack}
          className="pt-1.5 pr-4 pb-2.5 pl-4"
          title={
            <PressableScale
              haptic="tap"
              accessibilityLabel={t('edit.open', { name: dot.name })}
              onPress={onOpenEdit}
              className="flex-row items-center justify-center gap-3"
            >
              <DotFace shape={dot.shape} color={dot.color} size={28} />
              <Text variant="bodyStrong" numberOfLines={1} className="shrink text-base leading-5">
                {dot.name}
              </Text>
            </PressableScale>
          }
          action={
            <IconButton
              icon="alarm"
              iconSize={17}
              accessibilityLabel={t('routines.title')}
              onPress={onOpenRoutines}
            />
          }
        />
      }
    >
      <KeyboardChatScrollView
        ref={scrollRef}
        offset={keyboardOffset}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          gap: 20,
          paddingHorizontal: 16,
          paddingTop: FADE,
          paddingBottom: 16,
        }}
        onContentSizeChange={() => {
          // Opens at the last message; only an answer coming in scrolls visibly.
          scrollRef.current?.scrollToEnd({ animated: positioned.current && !!pending });
          if (rows.length) positioned.current = true;
        }}
      >
        <SystemLine
          className="my-2"
          title={t('chat.created')}
          meta={`${dot.name} · ${format.eventWhen(dot.createdAt, today)}`}
        />
        {rows}
      </KeyboardChatScrollView>
      <Gradient from="top" size={FADE} />
      <KeyboardStickyView offset={{ closed: 0, opened: keyboardOffset }}>
        <View className="bg-bg" style={{ paddingBottom: footerInset }}>
          <ThreadComposer dotName={dot.name} asksForFood={dot.builtin} {...composer} />
        </View>
      </KeyboardStickyView>
    </Screen>
  );
}
