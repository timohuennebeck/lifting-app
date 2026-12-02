import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/shared/ui/button';
import { Sheet } from '@/shared/ui/sheet';
import { Text } from '@/shared/ui/text';
import { TextButton } from '@/shared/ui/text-button';

import type { Dot } from '../data/dots';
import { DotFace } from './dot-face';

export interface PushSheetProps {
  dot: Dot;
  visible: boolean;
  /** "Erlauben": the system's question follows. */
  onAllow: () => void;
  /** "Später", the backdrop or a drag. */
  onClose: () => void;
}

/**
 * Asked once a dot is made (design "Push-Ask"): whether it may also write while the app is
 * closed, before the system's own question.
 */
export function PushSheet({ dot, visible, onAllow, onClose }: PushSheetProps) {
  const { t } = useTranslation('dots');
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View className="items-center gap-4 px-1 pt-2">
        <DotFace shape={dot.shape} color={dot.color} size={72} />
        <View className="gap-1.5">
          <Text variant="headline" className="text-center">
            {t('push.title')}
          </Text>
          <Text variant="paragraph" tone="subtle" className="text-center">
            {t('push.text', { name: dot.name })}
          </Text>
        </View>
      </View>
      <View className="gap-1 pt-6">
        <Button label={t('push.allow')} onPress={onAllow} />
        <TextButton label={t('push.later')} tone="muted" onPress={onClose} />
      </View>
    </Sheet>
  );
}
