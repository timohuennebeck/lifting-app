import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/shared/ui/button';
import { Sheet } from '@/shared/ui/sheet';
import { Text } from '@/shared/ui/text';
import { TextButton } from '@/shared/ui/text-button';

export interface PushSheetProps {
  /** The dot just made: the text says who would write. */
  dotName: string;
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
export function PushSheet({ dotName, visible, onAllow, onClose }: PushSheetProps) {
  const { t } = useTranslation('dots');
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View className="gap-1.5 px-1 pt-2">
        <Text variant="headline" className="text-center">
          {t('push.title')}
        </Text>
        <Text variant="paragraph" tone="subtle" className="text-center">
          {t('push.text', { name: dotName })}
        </Text>
      </View>
      <View className="gap-1 pt-6">
        <Button label={t('push.allow')} onPress={onAllow} />
        <TextButton label={t('push.later')} tone="muted" onPress={onClose} />
      </View>
    </Sheet>
  );
}
