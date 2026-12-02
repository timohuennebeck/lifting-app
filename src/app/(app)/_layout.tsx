import { Stack } from 'expo-router';

import { useAnalyticsPerson } from '@/features/auth/hooks/use-analytics-person';
import { useCoachNotifications } from '@/features/coaches/hooks/use-coach-notifications';
import { LegalUpdateGate } from '@/features/legal/components/legal-update-gate';
import { useSubscriptionGate } from '@/features/paywall/hooks/use-subscription-gate';
import { useAttachmentUploadQueue } from '@/features/support/hooks/use-attachment-upload-queue';
import { useEndWorkoutActivity } from '@/features/workout/hooks/use-end-workout-activity';
import { useSendPendingHistory } from '@/features/workout-import/hooks/use-send-pending-history';
import { useSyncAccountLanguage } from '@/shared/hooks/use-sync-account-language';
import { colors } from '@/shared/lib/theme';

// A link into the app (the App Shortcuts, a notification) opens over the tabs, so going back
// leads there.
export const unstable_settings = { initialRouteName: '(tabs)' };

export default function AppLayout() {
  // Background uploads of ticket screenshots, also after restarts.
  useAttachmentUploadQueue();
  useSyncAccountLanguage();
  useAnalyticsPerson();
  // The whole app is Pro: without a subscription only the paywall, the account and a running
  // workout stay open (see useSubscriptionGate).
  useSubscriptionGate();
  // The Lock Screen / Dynamic Island workout goes when no workout runs any more.
  useEndWorkoutActivity();
  // A workout history imported in onboarding goes to the account after sign-up.
  useSendPendingHistory();
  // The coaches' push notifications: this phone's token, and a tap opens the coach's chat.
  useCoachNotifications();

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="workout/[id]" options={{ gestureEnabled: false }} />
        {/*
          Just finished (`?finished=1`): fades in over the workout and only its X leaves; from the
          history it slides in and swipes back like any page.
        */}
        <Stack.Screen
          name="workout/summary/[id]"
          options={({ route }) => {
            const finished = !!(route.params as { finished?: string } | undefined)?.finished;
            return { gestureEnabled: !finished, animation: finished ? 'fade' : 'default' };
          }}
        />
        <Stack.Screen name="progress-check" options={{ gestureEnabled: false }} />
        <Stack.Screen name="pro" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="support" />
        <Stack.Screen name="search" options={{ animation: 'slide_from_right' }} />
        {/* A tapped photo of a coach's chat fades in instead of sliding. */}
        <Stack.Screen name="coaches/photo" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
      {/* Above every screen while a new legal version needs the user's consent. */}
      <LegalUpdateGate />
    </>
  );
}
