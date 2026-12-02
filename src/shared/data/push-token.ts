import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { i18n } from '@/shared/i18n';
import { devicePlatform } from '@/shared/lib/platform';

import { supabase } from './supabase';

/** Android shows notifications in a channel the user can turn off in the system settings. */
const CHANNEL = 'coaches';

/** Push only reaches real phones; a simulator has no token. */
const canPush = () => Device.isDevice && devicePlatform !== null;

async function expoToken() {
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : {});
  return data;
}

/** Whether the system would still show its question: nobody has answered it yet. */
export async function canAskForPush() {
  if (!canPush()) return false;
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'undetermined';
}

/**
 * Saves this phone's push token for the signed-in user, if notifications are allowed; called at
 * launch too, as a token can change. Never throws.
 */
export async function registerPushToken() {
  try {
    if (!canPush()) return;
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: i18n.t('coaches:push.channel'),
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const { error } = await supabase.rpc('register_push_token', {
      p_token: await expoToken(),
      p_platform: devicePlatform,
    });
    if (error) throw error;
  } catch (error) {
    console.warn('Registering the push token failed', error);
  }
}

/** Shows the system's question; with a yes the token is saved. Resolves whether it was a yes. */
export async function allowPush() {
  const { granted } = await Notifications.requestPermissionsAsync();
  if (granted) await registerPushToken();
  return granted;
}

/**
 * Before signing out: this phone stops getting the account's notifications. Never throws, and
 * gives up after a moment so signing out works offline.
 */
export async function forgetPushToken() {
  try {
    if (!canPush()) return;
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return;
    const token = await expoToken();
    await Promise.race([
      supabase.from('push_tokens').delete().eq('token', token),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  } catch (error) {
    console.warn('Removing the push token failed', error);
  }
}
