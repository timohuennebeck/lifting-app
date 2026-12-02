import { View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { getOrInsert } from '@/shared/lib/map';
import { colors } from '@/shared/lib/theme';

import { COACH_COLORS, type CoachLook } from '../lib/looks';

// Both bodies on a 100 × 100 grid (design "Kai").
const SQUIRCLE = 'M50 8 C84 8 92 16 92 50 C92 84 84 92 50 92 C16 92 8 84 8 50 C8 16 16 8 50 8 Z';
const PETALS = [
  [50, 24, 20],
  [74.7, 42, 20],
  [65.3, 71, 20],
  [34.7, 71, 20],
  [25.3, 42, 20],
  [50, 52, 28],
] as const;
/** The eyes' centres on the grid; each is 10 wide and 20 tall. */
const EYES = [37, 63] as const;
const CYCLE = '5s';

/** A quick blink early in the cycle. */
const BLINK: CSSAnimationKeyframes = {
  '0%': { transform: [{ scaleY: 1 }] },
  '24%': { transform: [{ scaleY: 1 }] },
  '27%': { transform: [{ scaleY: 0.12 }] },
  '30%': { transform: [{ scaleY: 1 }] },
  '100%': { transform: [{ scaleY: 1 }] },
};

const glances = new Map<number, CSSAnimationKeyframes>();

/** Later in the cycle the eyes go up and to the right, as if thinking, and come back. */
const glanceOf = (size: number) =>
  getOrInsert(glances, size, () => {
    const rest = { transform: [{ translateX: 0 }, { translateY: 0 }] };
    const away = { transform: [{ translateX: size * 0.05 }, { translateY: size * -0.09 }] };
    return { '0%': rest, '45%': rest, '52%': away, '80%': away, '87%': rest, '100%': rest };
  });

export interface CoachDotProps extends CoachLook {
  size: number;
  /** false: the eyes rest (rows of a list, the shapes to pick from). */
  animated?: boolean;
}

/**
 * A coach's face: its body in its colour with two dark eyes that blink and glance away every few
 * seconds (design "Kai").
 */
export function CoachDot({ shape, color, size, animated = true }: CoachDotProps) {
  const fill = COACH_COLORS[color];
  const loop = {
    animationDuration: CYCLE,
    animationIterationCount: 'infinite',
    animationTimingFunction: 'ease-in-out',
  } as const;
  return (
    <View
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {shape === 'flower' ? (
          PETALS.map(([cx, cy, r]) => (
            <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={fill} />
          ))
        ) : (
          <Path d={SQUIRCLE} fill={fill} />
        )}
      </Svg>
      <Animated.View
        pointerEvents="none"
        className="absolute inset-0"
        style={animated ? { animationName: glanceOf(size), ...loop } : undefined}
      >
        {EYES.map((x) => (
          <Animated.View
            key={x}
            className="absolute"
            style={[
              {
                left: (size * (x - 5)) / 100,
                top: size * 0.4,
                width: size * 0.1,
                height: size * 0.2,
              },
              animated ? { animationName: BLINK, ...loop } : undefined,
            ]}
          >
            <View
              className="flex-1"
              style={{
                borderRadius: size * 0.05,
                backgroundColor: colors.bg,
                transform: [{ rotate: '-10deg' }],
              }}
            />
          </Animated.View>
        ))}
      </Animated.View>
    </View>
  );
}
