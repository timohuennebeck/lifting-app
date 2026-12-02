import { View } from 'react-native';

import { cn } from '@/shared/lib/cn';
import { CheckBadge } from '@/shared/ui/check-item';
import { Text } from '@/shared/ui/text';

export interface DayDividerProps {
  label: string;
  first?: boolean;
}

/** "TODAY" / "YESTERDAY" between a chat's messages of different days. */
export function DayDivider({ label, first }: DayDividerProps) {
  return (
    <Text
      variant="overline"
      className={cn('self-center text-[11px] tracking-[0.9px] text-dim', !first && 'mt-2')}
    >
      {label}
    </Text>
  );
}

export interface SystemLineProps {
  title: string;
  meta?: string | null;
  /** Accent check for something that now holds, grey for a plain note ("Ticket created"). */
  highlight?: boolean;
  /** Overrides the space above and below. */
  className?: string;
}

/** Centred event such as "Ticket #1043 created · Bug · just now" (01f-3e, 01f·B-4b). */
export function SystemLine({ title, meta, highlight, className }: SystemLineProps) {
  return (
    <View className={cn('my-4 flex-row items-center gap-2.5 self-center pr-3.5 pl-1.5', className)}>
      <CheckBadge size={20} glyph={11} className={cn(!highlight && 'bg-subtle')} />
      <View className="shrink gap-0.5">
        <Text variant="caption" className="text-xs leading-4">
          {title}
        </Text>
        {meta ? <Text className="font-inter text-xs leading-4 text-subtle">{meta}</Text> : null}
      </View>
    </View>
  );
}
