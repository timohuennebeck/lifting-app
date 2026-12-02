import { Redirect } from 'expo-router';

import { useProfile } from '@/shared/data/profile';
import { Screen } from '@/shared/ui/screen';

import { useCoaches } from '../data/coaches';

/**
 * Where the "Ask coach" App Shortcut (the Action button) lands: on to the default coach's chat
 * with voice input recording. Without a default it is the coach last written with; without any
 * coach, the Coach tab, which offers to make one.
 */
export function DefaultCoachScreen() {
  const { profile, isLoading } = useProfile();
  const { data: coaches } = useCoaches();
  if (isLoading || !coaches) return <Screen>{null}</Screen>;
  const coach = coaches.find((c) => c.id === profile?.defaultCoachId) ?? coaches.at(0);
  if (!coach) return <Redirect href="/coaches" />;
  return <Redirect href={{ pathname: '/coaches/[id]', params: { id: coach.id, voice: '1' } }} />;
}
