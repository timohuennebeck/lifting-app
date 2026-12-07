import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { TabScreen } from '@/shared/components/tab-screen';
import { cn } from '@/shared/lib/cn';
import { BodyMaps, MUSCLE_IDS, type MuscleId } from '@/shared/ui/muscle-map';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { RangeTabs } from '@/shared/ui/range-tabs';
import { Text } from '@/shared/ui/text';

import { MuscleSetRow } from '../components/muscle-set-row';
import { useMuscleCounts } from '../hooks/use-muscle-sets';
import { type MuscleCount, RARE_MUSCLES, type SetKind } from '../lib/muscle-sets';
import { useSetRangeStore } from '../stores/set-range-store';

const openMuscle = (muscle: MuscleId) =>
  router.push({ pathname: '/muscle/[id]', params: { id: muscle } });

interface LegendItemProps {
  label: string;
  kind: SetKind;
  /** The kind the page shows only, if any. */
  only: SetKind | null;
  onToggle: (kind: SetKind) => void;
}

/**
 * "Primär" or "Sekundär" with the mark its sets have in the bars. A tap shows only those sets,
 * a second all of them again; while the other kind is shown, it fades.
 */
function LegendItem({ label, kind, only, onToggle }: LegendItemProps) {
  const active = only === kind;
  return (
    <PressableScale
      haptic="select"
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => onToggle(kind)}
      className={cn(
        'h-8 flex-row items-center gap-2 rounded-full px-3',
        active && 'bg-elevated',
        !!only && !active && 'opacity-40',
      )}
    >
      <View
        className={cn('h-1.5 w-3 rounded-full', kind === 'primary' ? 'bg-accent' : 'bg-fg-2')}
      />
      <Text variant="caption" tone={active ? 'default' : 'subtle'}>
        {label}
      </Text>
    </PressableScale>
  );
}

/** A muscle's sets of the kind shown: all of them, or only the primary or secondary ones. */
const setsOf = (count: MuscleCount | undefined, only: SetKind | null) =>
  count ? (only ? count[only] : count.total) : 0;

/**
 * Sätze, the first page of the Fortschritt tab: how many sets each muscle got in the last 7 to
 * 90 days, on the body map (primary in neon, only secondary in grey) and as a list, most sets
 * first. A set counts in full for every muscle it works. Untrained muscles follow in grey with 0;
 * neck and shins only once they have sets. "Primär" or "Sekundär" shows only those sets, without
 * the untrained muscles. A row opens the muscle's page.
 */
export function SetsScreen() {
  const { t } = useTranslation('muscles');
  const range = useSetRangeStore((s) => s.range);
  const choose = useSetRangeStore((s) => s.choose);
  const { counts, isLoading } = useMuscleCounts(range);
  const [only, setOnly] = useState<SetKind | null>(null);
  const toggle = (kind: SetKind) => setOnly((current) => (current === kind ? null : kind));

  // Only secondary sets: those muscles in grey, also the ones with primary sets.
  const primary =
    only === 'secondary' ? [] : MUSCLE_IDS.filter((m) => (counts.get(m)?.primary ?? 0) > 0);
  const secondary = MUSCLE_IDS.filter((m) =>
    only === 'secondary'
      ? (counts.get(m)?.secondary ?? 0) > 0
      : only === null && !counts.get(m)?.primary && (counts.get(m)?.secondary ?? 0) > 0,
  );
  const max = Math.max(1, ...MUSCLE_IDS.map((m) => setsOf(counts.get(m), only)));
  const trained = MUSCLE_IDS.filter((m) => setsOf(counts.get(m), only) > 0).sort((a, b) => {
    const ca = counts.get(a);
    const cb = counts.get(b);
    return setsOf(cb, only) - setsOf(ca, only) || (cb?.primary ?? 0) - (ca?.primary ?? 0);
  });
  const untrained = only
    ? []
    : MUSCLE_IDS.filter((m) => !counts.has(m) && !RARE_MUSCLES.has(m)).sort((a, b) =>
        t(`names.${a}`).localeCompare(t(`names.${b}`)),
      );

  return (
    <TabScreen header={false}>
      <BodyMaps selected={primary} secondary={secondary} />
      <RangeTabs value={range} onChange={choose} className="mx-4 mt-1" />
      {isLoading ? null : (
        <>
          <View className="flex-row gap-1 px-1.5 pt-5 pb-1">
            <LegendItem
              label={t('breakdown.primary')}
              kind="primary"
              only={only}
              onToggle={toggle}
            />
            <LegendItem
              label={t('breakdown.secondary')}
              kind="secondary"
              only={only}
              onToggle={toggle}
            />
          </View>
          {[...trained, ...untrained].map((muscle) => (
            <MuscleSetRow
              key={muscle}
              muscle={muscle}
              count={counts.get(muscle)}
              max={max}
              only={only}
              onPress={openMuscle}
            />
          ))}
        </>
      )}
      <View className="h-4" />
    </TabScreen>
  );
}
