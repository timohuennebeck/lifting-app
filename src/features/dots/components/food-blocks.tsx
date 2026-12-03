import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useToday } from '@/shared/hooks/use-today';
import { addDays, fromIsoDate, toIsoDate } from '@/shared/lib/date';
import { formatNumber, formatShortDate } from '@/shared/lib/format';
import { Text } from '@/shared/ui/text';

import type { Block } from '../lib/blocks';
import { type MacroKey, MACROS, shareOf } from '../lib/macros';

type LoggedBlock = Extract<Block, { type: 'logged' }>;
type RemainingBlock = Extract<Block, { type: 'remaining' }>;
type EntriesBlock = Extract<Block, { type: 'entries' }>;
type RecapBlock = Extract<Block, { type: 'recap' }>;

const whole = (value: number) => formatNumber(Math.round(value), 0);

/** "484 kcal" or "28 g P". */
const amountText = (t: TFunction<'dots'>, key: MacroKey, amount: string) =>
  key === 'kcal' ? `${amount} kcal` : `${amount} g ${t(`blocks.short.${key}`)}`;

/**
 * "Eingetragen" under an answer that logged food: the energy and macros of what it logged, in
 * the columns and colours of "Fehlt noch" below it.
 */
function Logged({ block }: { block: LoggedBlock }) {
  const { t } = useTranslation('dots');
  return (
    <View className="gap-1.5">
      <Text className="font-inter text-xs leading-4 text-subtle">{t('blocks.logged')}</Text>
      <View className="flex-row gap-2">
        {MACROS.map(({ key, color }) => (
          <Text
            key={key}
            numberOfLines={1}
            className="min-w-0 flex-1 font-inter-semibold text-caption tabular-nums"
            style={{ color }}
          >
            {amountText(t, key, whole(block.added[key]))}
          </Text>
        ))}
      </View>
    </View>
  );
}

/**
 * "Fehlt noch" under an answer that logged food: per macro what is left of the day's target, over
 * a bar of what was eaten before (dark) and what this answer added (bright). Past the target it
 * shows by how much, with a plus.
 */
function Remaining({ block }: { block: RemainingBlock }) {
  const { t } = useTranslation('dots');
  const label = (key: MacroKey, left: number) =>
    amountText(t, key, `${left < 0 ? '+' : ''}${whole(Math.abs(left))}`);
  return (
    <View className="gap-1.5">
      <Text className="font-inter text-xs leading-4 text-subtle">{t('blocks.remaining')}</Text>
      <View className="flex-row gap-2">
        {MACROS.map(({ key, color, dark }) => {
          const target = block.targets[key];
          const before = shareOf(block.before[key], target);
          const added = Math.min(shareOf(block.added[key], target), 100 - before);
          return (
            <View key={key} className="min-w-0 flex-1 gap-1">
              <View className="h-[3px] flex-row gap-0.5 overflow-hidden rounded-xs">
                {before > 0 ? (
                  <View style={{ width: `${before}%`, backgroundColor: dark }} />
                ) : null}
                {added > 0 ? <View style={{ width: `${added}%`, backgroundColor: color }} /> : null}
                {before + added < 100 ? <View className="flex-1 bg-control" /> : null}
              </View>
              <Text
                numberOfLines={1}
                className="font-inter text-xs leading-4 tabular-nums"
                style={{ color }}
              >
                {label(key, target - block.before[key] - block.added[key])}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** A day against its targets: one row and bar per macro, "2.014 von 2.600 kcal". */
function Recap({ block }: { block: RecapBlock }) {
  const { t } = useTranslation('dots');
  return (
    <View className="gap-3">
      {MACROS.map(({ key, color }) => {
        const eaten = block.eaten[key];
        const target = block.targets[key];
        const share = shareOf(eaten, target);
        return (
          <View key={key} className="gap-[5px]">
            <View className="flex-row justify-between gap-3">
              <Text className="font-inter-semibold text-caption" style={{ color }}>
                {t(`blocks.${key}`)}
              </Text>
              <Text className="font-inter text-caption text-muted tabular-nums">
                {t('blocks.of', {
                  value: whole(eaten),
                  target: whole(target),
                  unit: key === 'kcal' ? 'kcal' : 'g',
                })}
              </Text>
            </View>
            <View className="h-1 flex-row gap-0.5 overflow-hidden rounded-xs">
              {share > 0 ? <View style={{ width: `${share}%`, backgroundColor: color }} /> : null}
              {share < 100 ? <View className="flex-1 bg-control" /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A day's entries one by one: when, what and its energy ("Heute gegessen"). */
function Entries({ block }: { block: EntriesBlock }) {
  const { t } = useTranslation('dots');
  const today = toIsoDate(new Date(useToday()));
  let title = t('blocks.eatenOn', { date: formatShortDate(fromIsoDate(block.date)) });
  if (block.date === today) title = t('blocks.eatenToday');
  else if (block.date === toIsoDate(addDays(fromIsoDate(today), -1))) {
    title = t('blocks.eatenYesterday');
  }
  return (
    <View className="gap-2.5">
      <Text className="font-inter-semibold text-caption tracking-[0.8px] text-subtle uppercase">
        {title}
      </Text>
      {block.entries.length ? (
        <View className="gap-3.5">
          {block.entries.map((entry, i) => (
            <View key={i} className="flex-row items-baseline gap-3">
              <Text className="w-11 font-inter text-caption text-subtle tabular-nums">
                {entry.time}
              </Text>
              <Text className="min-w-0 flex-1 font-inter text-label leading-[21px]">
                {entry.name}
              </Text>
              <Text className="font-inter text-label leading-[21px] text-muted tabular-nums">
                {whole(entry.kcal)} kcal
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text className="font-inter text-label text-muted">{t('blocks.nothing')}</Text>
      )}
    </View>
  );
}

/** What the app draws with an answer about the user's food. */
export function FoodBlock({ block }: { block: Block }) {
  switch (block.type) {
    case 'logged':
      return <Logged block={block} />;
    case 'remaining':
      return <Remaining block={block} />;
    case 'recap':
      return <Recap block={block} />;
    case 'entries':
      return <Entries block={block} />;
  }
}
