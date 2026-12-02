import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { colors } from '@/shared/lib/theme';
import { Icon } from '@/shared/ui/icon';
import { PressableScale } from '@/shared/ui/pressable-scale';

import type { CoachPhotoDraft } from '../hooks/use-coach-photo-draft';

/** The photos going along, as tiles over the field's text; each can be taken off again. */
export function PhotoTiles({ draft }: { draft: CoachPhotoDraft }) {
  const { t } = useTranslation('coaches');
  return (
    <View className="flex-row flex-wrap gap-2.5 px-2">
      {draft.photos.map((photo) => (
        <View key={photo.id} className="h-18 w-13 overflow-hidden rounded-xl bg-chip">
          <Image source={{ uri: photo.uri }} contentFit="cover" style={{ flex: 1 }} />
          {photo.ready ? null : (
            <View className="absolute inset-0 items-center justify-center bg-black/45">
              <ActivityIndicator color={colors.fg} />
            </View>
          )}
          <PressableScale
            haptic="select"
            hitSlop={8}
            accessibilityLabel={t('chat.removePhoto')}
            onPress={() => draft.remove(photo.id)}
            className="absolute top-1 right-1 size-5.5 items-center justify-center rounded-full bg-elevated"
          >
            <Icon name="close" size={8} />
          </PressableScale>
        </View>
      ))}
    </View>
  );
}
