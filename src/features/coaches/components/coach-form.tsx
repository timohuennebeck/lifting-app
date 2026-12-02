import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { cn } from '@/shared/lib/cn';
import { COACH_NAME_MAX } from '@/shared/lib/limits';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { COACH_COLOR_NAMES, COACH_COLORS, COACH_SHAPES, type CoachLook } from '../lib/looks';
import { CoachDot } from './coach-dot';

export interface CoachFormProps {
  name: string;
  onChangeName: (name: string) => void;
  look: CoachLook;
  onChangeLook: (look: CoachLook) => void;
  /** The size of the coach's face above the name. */
  dotSize: number;
  /** Under the name: what the name is for (a new coach). */
  hint?: string;
  /** The keyboard comes up with the screen (a new coach). */
  autoFocus?: boolean;
}

/**
 * What makes a coach (designs "New-Dot", "Coach-Settings"): its face as it will look, its name,
 * one of two shapes and one of twelve colours.
 */
export function CoachForm({
  name,
  onChangeName,
  look,
  onChangeLook,
  dotSize,
  hint,
  autoFocus,
}: CoachFormProps) {
  const { t } = useTranslation('coaches');
  return (
    <View className="gap-5 px-5 pt-3">
      <View className="items-center py-2">
        <CoachDot {...look} size={dotSize} />
      </View>
      <View className="gap-2">
        <TextField
          value={name}
          onChangeText={onChangeName}
          accessibilityLabel={t('form.name')}
          placeholder={t('form.namePlaceholder')}
          maxLength={COACH_NAME_MAX}
          textAlign="center"
          autoCapitalize="sentences"
          autoCorrect={false}
          returnKeyType="done"
          autoFocus={autoFocus}
        />
        {hint ? (
          <Text className="text-center font-inter text-caption leading-[18px] text-subtle">
            {hint}
          </Text>
        ) : null}
      </View>
      <View className="flex-row gap-2 px-14" accessibilityRole="radiogroup">
        {COACH_SHAPES.map((shape) => {
          const selected = shape === look.shape;
          return (
            <PressableScale
              key={shape}
              haptic="select"
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`form.shapes.${shape}`)}
              onPress={() => onChangeLook({ ...look, shape })}
              className="aspect-square flex-1 items-center justify-center rounded-[22px] border border-line bg-surface"
            >
              {/* Over the line, so the tile doesn't shift when picked. */}
              {selected ? (
                <View
                  pointerEvents="none"
                  className="absolute -inset-px rounded-[22px] border-2 border-accent"
                />
              ) : null}
              <CoachDot shape={shape} color={look.color} size={36} animated={false} />
            </PressableScale>
          );
        })}
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-2" accessibilityRole="radiogroup">
        {COACH_COLOR_NAMES.map((color) => {
          const selected = color === look.color;
          return (
            // Six to a row.
            <View key={color} className="w-1/6 items-center">
              <PressableScale
                haptic="select"
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={t(`form.colors.${color}`)}
                onPress={() => onChangeLook({ ...look, color })}
                className={cn(
                  'size-11 items-center justify-center rounded-full border-2',
                  selected ? 'border-accent' : 'border-transparent',
                )}
              >
                <View
                  className="size-8 rounded-full"
                  style={{ backgroundColor: COACH_COLORS[color] }}
                />
              </PressableScale>
            </View>
          );
        })}
      </View>
    </View>
  );
}
