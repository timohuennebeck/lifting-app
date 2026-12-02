import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { colors } from '@/shared/lib/theme';
import { Icon } from '@/shared/ui/icon';
import { PressableScale } from '@/shared/ui/pressable-scale';

import { useCoachPhotoUrl } from '../data/coach-photos';

const GAP = 4;
/** One photo alone, and the width several share. */
const SINGLE = { width: 220, height: 165 };
const GROUP_WIDTH = 250;
const CELL_WIDTH = (GROUP_WIDTH - GAP) / 2;
const CELL_HEIGHT = 100;

interface PhotoProps {
  path: string;
  width: number;
  height: number;
  onOpen: (path: string) => void;
}

/** One photo of a message; tap opens it, a failed load retries. */
function Photo({ path, width, height, onOpen }: PhotoProps) {
  const { t } = useTranslation('coaches');
  const { data: uri, isError, refetch } = useCoachPhotoUrl(path);
  return (
    <PressableScale
      haptic="select"
      accessibilityLabel={t('chat.openPhoto')}
      onPress={() => (uri ? onOpen(path) : void refetch())}
      className="items-center justify-center bg-raised"
      style={{ width, height }}
    >
      {uri ? (
        <Image
          // Signed URLs change; the storage path keeps the disk cache hit.
          source={{ uri, cacheKey: path }}
          contentFit="cover"
          transition={150}
          style={StyleSheet.absoluteFill}
        />
      ) : isError ? (
        <Icon name="refresh" size={16} color={colors.subtle} />
      ) : (
        <ActivityIndicator color={colors.subtle} />
      )}
    </PressableScale>
  );
}

export interface ThreadPhotosProps {
  /** One to four paths in the coach-photos bucket. */
  paths: string[];
  onOpen: (path: string) => void;
}

/**
 * The photos of a message above its bubble (design "Photo-Sent"): one alone, two side by side,
 * three as one tall beside two, four as a square.
 */
export function ThreadPhotos({ paths, onOpen }: ThreadPhotosProps) {
  if (paths.length === 1) {
    return (
      <View className="overflow-hidden rounded-[18px]">
        <Photo path={paths[0]} {...SINGLE} onOpen={onOpen} />
      </View>
    );
  }
  const [first, ...rest] = paths;
  const tall = paths.length === 3;
  return (
    <View
      className="flex-row flex-wrap overflow-hidden rounded-[18px]"
      style={{ width: GROUP_WIDTH, gap: GAP }}
    >
      {tall ? (
        <>
          <Photo path={first} width={CELL_WIDTH} height={CELL_HEIGHT * 2 + GAP} onOpen={onOpen} />
          <View style={{ gap: GAP }}>
            {rest.map((path) => (
              <Photo
                key={path}
                path={path}
                width={CELL_WIDTH}
                height={CELL_HEIGHT}
                onOpen={onOpen}
              />
            ))}
          </View>
        </>
      ) : (
        paths.map((path) => (
          <Photo
            key={path}
            path={path}
            width={CELL_WIDTH}
            height={paths.length === 2 ? SINGLE.height : CELL_HEIGHT}
            onOpen={onOpen}
          />
        ))
      )}
    </View>
  );
}
