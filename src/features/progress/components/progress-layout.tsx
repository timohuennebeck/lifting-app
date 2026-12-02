import { TopTabs } from 'expo-router/js-top-tabs';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SwipeTabs } from '@/shared/components/swipe-tabs';
import { TabHeader } from '@/shared/components/tab-header';

/**
 * Fortschritt tab: the tabs' shared header over the swipeable pages "Sätze" (sets per muscle)
 * and "Körper" (progress checks, /progress/body). Both stay mounted.
 */
export function ProgressLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <TabHeader />
      <SwipeTabs>
        <TopTabs.Screen name="index" options={{ title: t('tabs.sets') }} />
        <TopTabs.Screen name="body" options={{ title: t('tabs.body') }} />
      </SwipeTabs>
    </View>
  );
}
