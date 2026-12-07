import { router } from 'expo-router';
import { type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { cn } from '@/shared/lib/cn';
import { colors } from '@/shared/lib/theme';
import { CoachMark } from '@/shared/ui/coach-mark';
import { Icon } from '@/shared/ui/icon';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { Text } from '@/shared/ui/text';

import { type DotSummary, useDots } from '../data/dots';
import { isUnread, useDotSeenStore, useHasUnread } from '../stores/seen-store';
import { DotFace } from './dot-face';
import { DotRow } from './dot-rows';

/** The faces in the strip; a ring around one takes 6 pt more on each side. */
const FACE = 48;
/** Dots with news listed on the Training tab; the Dots tab has the rest. */
const NEWS_MAX = 3;

const openDot = (dot: DotSummary) => router.push(`/dots/${dot.id}`);
const newDot = () => router.push('/dots/new');
const openDots = () => router.navigate('/dots');

/** The user's dots, and the ones that wrote since their chat was last open, newest first. */
export function useHomeDots() {
  const { data } = useDots();
  const seen = useDotSeenStore((s) => s.seen);
  const dots = useMemo(() => data ?? [], [data]);
  const unread = useMemo(
    () =>
      dots
        .filter((dot) => isUnread(dot.lastDotAt, seen[dot.id]))
        .sort((a, b) => (b.lastDotAt ?? '').localeCompare(a.lastDotAt ?? '')),
    [dots, seen],
  );
  return { dots, unread };
}

interface TileProps {
  label: string;
  accessibilityLabel?: string;
  /** In white and bold: the dot has news. */
  strong?: boolean;
  onPress: () => void;
  children: ReactNode;
}

function Tile({ label, accessibilityLabel, strong, onPress, children }: TileProps) {
  return (
    <PressableScale
      haptic="tap"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      className="w-17 items-center gap-1.5"
    >
      <View className="size-15 items-center justify-center">{children}</View>
      <Text
        numberOfLines={1}
        className={cn(
          'max-w-full text-xs leading-4',
          strong ? 'font-inter-semibold text-fg' : 'font-inter-medium text-subtle',
        )}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

/** A dot in the strip: a ring along its outline while it has news, and its eyes awake. */
function StripDot({ dot }: { dot: DotSummary }) {
  const { t } = useTranslation('dots');
  const unread = useHasUnread(dot.id, dot.lastDotAt);
  return (
    <Tile
      label={dot.name}
      accessibilityLabel={unread ? `${dot.name}, ${t('list.unread')}` : dot.name}
      strong={unread}
      onPress={() => openDot(dot)}
    >
      <DotFace shape={dot.shape} color={dot.color} size={FACE} animated={unread} ringed={unread} />
    </Tile>
  );
}

export interface DotsStripProps {
  dots: DotSummary[];
  /** Kai, first in the strip: his card and its field. */
  onKai: () => void;
}

/** Kai and the user's dots in a row on the Training tab, then a way to make a new one. */
export function DotsStrip({ dots, onKai }: DotsStripProps) {
  const { t } = useTranslation('dots');
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-1 px-2.5 pt-2"
    >
      <Tile label={t('home.kai')} onPress={onKai}>
        <CoachMark size={FACE} />
      </Tile>
      {dots.map((dot) => (
        <StripDot key={dot.id} dot={dot} />
      ))}
      <Tile label={t('home.new')} accessibilityLabel={t('new.title')} onPress={newDot}>
        <View className="size-12 items-center justify-center rounded-full bg-surface">
          <Icon name="plus" size={15} color={colors.muted} />
        </View>
      </Tile>
    </ScrollView>
  );
}

/** The dots with news as the Dots tab lists them; past three, a link to the rest. */
export function DotsNews({ unread }: { unread: DotSummary[] }) {
  const { t } = useTranslation('dots');
  const more = unread.length - NEWS_MAX;
  return (
    <View className="px-4">
      {unread.slice(0, NEWS_MAX).map((dot) => (
        <DotRow key={dot.id} dot={dot} onOpen={() => openDot(dot)} />
      ))}
      {more > 0 ? (
        <PressableScale haptic="tap" onPress={openDots} className="self-start px-1 py-2">
          <Text variant="caption" tone="accent">
            {t('home.more', { count: more })}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}
