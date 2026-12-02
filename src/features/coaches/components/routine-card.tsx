import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Icon } from '@/shared/ui/icon';
import { Text } from '@/shared/ui/text';
import { ToggleSwitch } from '@/shared/ui/toggle-switch';

import type { CoachRoutine } from '../data/coach-routines';
import { routineWhen } from '../lib/routine-format';

export interface RoutineCardProps {
  routine: CoachRoutine;
  onToggle: (enabled: boolean) => void;
}

/** One routine (design "Routines"): the alarm clock, its name and when it runs, and its switch. */
export function RoutineCard({ routine, onToggle }: RoutineCardProps) {
  const { t } = useTranslation('coaches');
  return (
    <View className="flex-row items-center gap-3.5 rounded-[18px] bg-surface py-3.5 pr-3 pl-2.5">
      <View className="size-10 items-center justify-center rounded-full bg-elevated">
        <Icon name="alarm" size={18} />
      </View>
      <View className="min-w-0 flex-1 gap-0.75">
        <Text variant="bodyStrong" numberOfLines={1}>
          {routine.title}
        </Text>
        <Text variant="caption" tone="muted" className="font-inter" numberOfLines={1}>
          {routineWhen(routine.time, routine.weekdays, t)}
        </Text>
      </View>
      <ToggleSwitch
        value={routine.enabled}
        onChange={onToggle}
        accessibilityLabel={routine.title}
      />
    </View>
  );
}
