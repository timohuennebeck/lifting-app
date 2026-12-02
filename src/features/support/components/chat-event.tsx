import { View } from 'react-native';

import { colors } from '@/shared/lib/theme';
import { Icon } from '@/shared/ui/icon';
import { Text } from '@/shared/ui/text';

export interface DoneLineProps {
  label: string;
  /** Team note of the status change, shown as written. */
  note?: string | null;
}

/** "✓ Ticket closed" under the last message (01f·B-2). */
export function DoneLine({ label, note }: DoneLineProps) {
  return (
    <View className="mt-3.5 items-center gap-0.5">
      <View className="flex-row items-center gap-1.5">
        <Icon name="check" size={12} color={colors.muted} />
        <Text variant="caption" className="text-xs text-muted">
          {label}
        </Text>
      </View>
      {note ? <Text className="font-inter text-xs leading-4 text-subtle">{note}</Text> : null}
    </View>
  );
}
