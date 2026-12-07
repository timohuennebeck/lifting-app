import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { plainText } from '@/shared/lib/answer-text';
import { cn } from '@/shared/lib/cn';
import { haptics } from '@/shared/lib/haptics';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { Text } from '@/shared/ui/text';

import type { DotSummary } from '../data/dots';
import { useThreadFormat } from '../hooks/use-thread-format';
import { useHasUnread } from '../stores/seen-store';
import { DotFace } from './dot-face';

export interface DotItemProps {
  dot: DotSummary;
  onOpen: () => void;
  /** A long press: make it the default, edit or delete it; without it, nothing. */
  onActions?: () => void;
}

function longPress(onActions: (() => void) | undefined) {
  if (!onActions) return;
  haptics.press();
  onActions();
}

export interface DotTileProps extends DotItemProps {
  /** The face's size: smaller once there are more than four dots. */
  size: number;
}

/** A dot at the top of the tab: its face, blinking, with its name and a mark for news. */
export function DotTile({ dot, size, onOpen, onActions }: DotTileProps) {
  const { t } = useTranslation('dots');
  const unread = useHasUnread(dot.id, dot.lastDotAt);
  return (
    <PressableScale
      haptic="tap"
      accessibilityLabel={unread ? `${dot.name}, ${t('list.unread')}` : dot.name}
      onPress={onOpen}
      onLongPress={() => longPress(onActions)}
      className="items-center gap-2"
    >
      <View>
        <DotFace shape={dot.shape} color={dot.color} size={size} />
        {unread ? (
          <View className="absolute top-0.5 right-0.5 size-4 rounded-full border-[3px] border-bg bg-accent" />
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        className={cn(
          'max-w-full text-sm',
          unread ? 'font-inter-semibold text-fg' : 'font-inter text-fg-2',
        )}
      >
        {dot.name}
      </Text>
    </PressableScale>
  );
}

export interface DotRowProps extends DotItemProps {
  /** The dot the Action button opens. */
  isDefault?: boolean;
}

/** A dot in the list: what was last written in its chat and when (design "Dots"). */
export function DotRow({ dot, isDefault, onOpen, onActions }: DotRowProps) {
  const { t } = useTranslation('dots');
  const format = useThreadFormat();
  const unread = useHasUnread(dot.id, dot.lastDotAt);
  const { last } = dot;
  let preview = t('list.empty');
  if (last?.fromDot) preview = plainText(last.text);
  else if (last?.text) preview = t('list.you', { text: last.text });
  else if (last) preview = t('list.you', { text: t('list.photos', { count: last.photos }) });
  return (
    <PressableScale
      haptic="tap"
      activeScale={0.98}
      onPress={onOpen}
      onLongPress={() => longPress(onActions)}
      className="flex-row items-center gap-3.5 px-1 py-2.5"
    >
      <DotFace shape={dot.shape} color={dot.color} size={46} animated={false} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-baseline justify-between gap-3">
          <View className="min-w-0 shrink flex-row items-center gap-2">
            <Text variant="bodyStrong" numberOfLines={1} className="shrink text-base">
              {dot.name}
            </Text>
            {isDefault ? (
              <View className="rounded-full bg-elevated px-2 py-0.5">
                <Text className="font-inter-semibold text-[11px] leading-4 text-muted">
                  {t('list.default')}
                </Text>
              </View>
            ) : null}
          </View>
          {last ? (
            <Text className={cn('font-inter text-caption', unread ? 'text-accent' : 'text-subtle')}>
              {format.rowWhen(last.at)}
            </Text>
          ) : null}
        </View>
        <Text
          numberOfLines={1}
          className={cn('font-inter text-sm leading-[19px]', unread ? 'text-fg' : 'text-muted')}
        >
          {preview}
        </Text>
      </View>
    </PressableScale>
  );
}
