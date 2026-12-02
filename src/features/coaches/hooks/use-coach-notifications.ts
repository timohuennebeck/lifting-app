import { type Href, router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';

import { registerPushToken } from '@/shared/data/push-token';
import { useUserId } from '@/shared/stores/session-store';

import { useCoachSeenStore } from '../stores/seen-store';

/** The only place a notification may lead: a coach's chat. */
const COACH_URL = /^\/coaches\/[0-9a-f-]{36}$/i;

const urlOf = (notification: Notifications.Notification) => {
  const { url } = notification.request.content.data ?? {};
  return typeof url === 'string' && COACH_URL.test(url) ? url : null;
};

// While the app is open a coach's message shows as a banner, unless its chat is on screen.
Notifications.setNotificationHandler({
  handleNotification: (notification) => {
    const { openCoachId } = useCoachSeenStore.getState();
    const shown = !openCoachId || urlOf(notification) !== `/coaches/${openCoachId}`;
    return Promise.resolve({
      shouldShowBanner: shown,
      shouldShowList: shown,
      shouldPlaySound: shown,
      shouldSetBadge: false,
    });
  },
});

/**
 * The coaches' push notifications, for the signed-in app: keeps this phone's token saved, and a
 * tap on a notification opens the coach's chat.
 */
export function useCoachNotifications() {
  const userId = useUserId();
  useEffect(() => {
    if (userId) void registerPushToken();
  }, [userId]);

  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const url = urlOf(response.notification);
    // Handled once: without clearing it the same tap would open the chat again later.
    Notifications.clearLastNotificationResponse();
    if (url) router.push(url as Href);
  }, [response]);
}
