import { Redirect } from 'expo-router';

import { useProfile } from '@/shared/data/profile';
import { Screen } from '@/shared/ui/screen';

import { useDots } from '../data/dots';

/**
 * Where the "Ask Dot" App Shortcut (the Action button) lands: on to the default dot's chat
 * with voice input recording. Without a default it is the built-in dot; while that hasn't synced
 * to a new account yet, the Dots tab.
 */
export function DefaultDotScreen() {
  const { profile, isLoading } = useProfile();
  const { data: dots } = useDots();
  if (isLoading || !dots) return <Screen>{null}</Screen>;
  const dot =
    dots.find((d) => d.id === profile?.defaultDotId) ?? dots.find((d) => d.builtin) ?? dots.at(0);
  if (!dot) return <Redirect href="/dots" />;
  return <Redirect href={{ pathname: '/dots/[id]', params: { id: dot.id, voice: '1' } }} />;
}
