import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { haptics } from '@/shared/lib/haptics';
import { Screen } from '@/shared/ui/screen';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { Text } from '@/shared/ui/text';

import { RoutineCard } from '../components/routine-card';
import { setRoutineEnabled, useCoachRoutines } from '../data/coach-routines';
import { useCoach } from '../data/coaches';

/**
 * A coach's routines (design "Routines"), each a card with its switch. The coach makes, changes
 * and deletes them when asked in the chat; here they are only turned on or off.
 */
export function CoachRoutinesScreen() {
  const { t } = useTranslation('coaches');
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: coach } = useCoach(id);
  const { data: routines } = useCoachRoutines(id);

  const toggle = (routineId: string, enabled: boolean) =>
    setRoutineEnabled(routineId, enabled).catch((error: unknown) => {
      console.error('Switching the routine failed', error);
      haptics.error();
    });

  return (
    <Screen scroll header={<ScreenHeader title={t('routines.title')} />}>
      {routines?.length === 0 ? (
        <View className="flex-1 items-center justify-center gap-2 px-8 pb-16">
          <Text variant="bodyStrong" className="text-center">
            {t('routines.empty.title')}
          </Text>
          <Text variant="paragraph" tone="subtle" className="text-center">
            {t('routines.empty.text', { name: coach?.name ?? '' })}
          </Text>
        </View>
      ) : (
        <View className="gap-2 px-4 pt-4">
          {routines?.map((routine) => (
            <RoutineCard
              key={routine.id}
              routine={routine}
              onToggle={(enabled) => void toggle(routine.id, enabled)}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}
