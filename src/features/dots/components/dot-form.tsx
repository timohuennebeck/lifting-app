import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { DOT_NAME_MAX } from '@/shared/lib/limits';
import { colors } from '@/shared/lib/theme';
import { Icon } from '@/shared/ui/icon';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { DOT_COLOR_NAMES, DOT_COLORS, DOT_SHAPES, type DotLook } from '../lib/looks';
import { DotFace } from './dot-face';

/** The shapes to pick from: as large as their ring leaves room for in a 56pt square. */
const SHAPE_SIZE = 44;
/** Five squares to a row. */
const SHAPES_WIDTH = 280;
const PENCIL_SIZE = 14;

export interface DotFormProps {
  name: string;
  onChangeName: (name: string) => void;
  look: DotLook;
  onChangeLook: (look: DotLook) => void;
  /** The size of the dot's face above the name. */
  dotSize: number;
  /** Under the name: what the name is for (a new dot). */
  hint?: string;
}

/**
 * What makes a dot (designs "New-Dot", "Coach-Settings"): its face as it will look with its
 * name under it, a shape and one of twelve colours. The name is a line with a pencil
 * that turns into the field when tapped; a dot without a name shows the field from the start.
 */
export function DotForm({ name, onChangeName, look, onChangeLook, dotSize, hint }: DotFormProps) {
  const { t } = useTranslation('dots');
  const [renaming, setRenaming] = useState(() => name.trim().length === 0);
  const showsField = renaming || name.trim().length === 0;
  const ring = DOT_COLORS[look.color];
  return (
    <View className="gap-5 px-5 pt-3">
      <View className="gap-2">
        <View className="items-center pt-2">
          <DotFace {...look} size={dotSize} />
        </View>
        {showsField ? (
          <TextField
            value={name}
            onChangeText={onChangeName}
            accessibilityLabel={t('form.name')}
            placeholder={t('form.namePlaceholder')}
            maxLength={DOT_NAME_MAX}
            textAlign="center"
            autoCapitalize="sentences"
            autoCorrect={false}
            returnKeyType="done"
            autoFocus
            onFocus={() => setRenaming(true)}
            onBlur={() => setRenaming(false)}
          />
        ) : (
          <PressableScale
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={t('form.rename')}
            accessibilityValue={{ text: name }}
            onPress={() => setRenaming(true)}
            className="h-11 flex-row items-center justify-center gap-2"
          >
            {/* As wide as the pencil, so the name sits under the middle of the dot. */}
            <View style={{ width: PENCIL_SIZE }} />
            <Text variant="headline" numberOfLines={1} className="shrink">
              {name}
            </Text>
            <Icon name="pencil" size={PENCIL_SIZE} color={colors.dim} />
          </PressableScale>
        )}
        {hint ? (
          <Text className="text-center font-inter text-caption leading-[18px] text-subtle">
            {hint}
          </Text>
        ) : null}
      </View>
      <View
        className="flex-row flex-wrap justify-center self-center"
        style={{ width: SHAPES_WIDTH }}
        accessibilityRole="radiogroup"
      >
        {DOT_SHAPES.map((shape) => {
          const selected = shape === look.shape;
          return (
            <PressableScale
              key={shape}
              haptic="select"
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`form.shapes.${shape}`)}
              onPress={() => onChangeLook({ ...look, shape })}
              className="size-14 items-center justify-center"
            >
              <DotFace
                shape={shape}
                color={look.color}
                size={SHAPE_SIZE}
                animated={false}
                ringed={selected}
              />
            </PressableScale>
          );
        })}
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-2" accessibilityRole="radiogroup">
        {DOT_COLOR_NAMES.map((color) => {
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
                className="size-11 items-center justify-center rounded-full border-2"
                style={{ borderColor: selected ? ring : 'transparent' }}
              >
                <View
                  className="size-8 rounded-full"
                  style={{ backgroundColor: DOT_COLORS[color] }}
                />
              </PressableScale>
            </View>
          );
        })}
      </View>
    </View>
  );
}
