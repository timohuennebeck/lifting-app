import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { plainText } from '@/shared/lib/answer-text';
import { cn } from '@/shared/lib/cn';
import { haptics } from '@/shared/lib/haptics';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { Text } from '@/shared/ui/text';

import type { CoachSummary } from '../data/coaches';
import { useThreadFormat } from '../hooks/use-thread-format';
import { useHasUnread } from '../stores/seen-store';
import { CoachDot } from './coach-dot';

export interface CoachItemProps {
  coach: CoachSummary;
  onOpen: () => void;
  /** A long press: make it the default, edit or delete it. */
  onActions: () => void;
}

function longPress(onActions: () => void) {
  haptics.press();
  onActions();
}

export interface CoachTileProps extends CoachItemProps {
  /** The face's size: smaller once there are more than four coaches. */
  size: number;
}

/** A coach at the top of the tab: its face, blinking, with its name and a mark for news. */
export function CoachTile({ coach, size, onOpen, onActions }: CoachTileProps) {
  const { t } = useTranslation('coaches');
  const unread = useHasUnread(coach.id, coach.lastCoachAt);
  return (
    <PressableScale
      haptic="tap"
      accessibilityLabel={unread ? `${coach.name}, ${t('list.unread')}` : coach.name}
      onPress={onOpen}
      onLongPress={() => longPress(onActions)}
      className="items-center gap-2"
    >
      <View>
        <CoachDot shape={coach.shape} color={coach.color} size={size} />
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
        {coach.name}
      </Text>
    </PressableScale>
  );
}

export interface CoachRowProps extends CoachItemProps {
  /** The coach the Action button opens. */
  isDefault: boolean;
}

/** A coach in the list: what was last written in its chat and when (design "Dots"). */
export function CoachRow({ coach, isDefault, onOpen, onActions }: CoachRowProps) {
  const { t } = useTranslation('coaches');
  const format = useThreadFormat();
  const unread = useHasUnread(coach.id, coach.lastCoachAt);
  const { last } = coach;
  let preview = t('list.empty');
  if (last?.fromCoach) preview = plainText(last.text);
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
      <CoachDot shape={coach.shape} color={coach.color} size={46} animated={false} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-baseline justify-between gap-3">
          <View className="min-w-0 shrink flex-row items-center gap-2">
            <Text variant="bodyStrong" numberOfLines={1} className="shrink text-base">
              {coach.name}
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
