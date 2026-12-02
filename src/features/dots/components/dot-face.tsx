import { View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { getOrInsert } from '@/shared/lib/map';
import { colors } from '@/shared/lib/theme';

import { DOT_COLORS, type DotLook } from '../lib/looks';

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
/** The ring round a picked dot, in points: how far it stands off the body and how thick it is. */
const RING_GAP = 4;
const RING_WIDTH = 2;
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

interface BodyProps {
  shape: DotLook['shape'];
  fill: string;
  /** How far the body is let out all round, in grid units. */
  grow?: number;
}

/** A dot's body on the grid, let out evenly so a larger one keeps the same outline. */
function Body({ shape, fill, grow = 0 }: BodyProps) {
  if (shape === 'flower') {
    return PETALS.map(([cx, cy, r]) => (
      <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r + grow} fill={fill} />
    ));
  }
  return (
    <Path d={SQUIRCLE} fill={fill} stroke={fill} strokeWidth={grow * 2} strokeLinejoin="round" />
  );
}

export interface DotFaceProps extends DotLook {
  size: number;
  /** false: the eyes rest (rows of a list, the shapes to pick from). */
  animated?: boolean;
  /** A ring in the dot's colour that follows its outline, outside its size (the picked shape). */
  ringed?: boolean;
}

/**
 * A dot's face: its body in its colour with two dark eyes that blink and glance away every few
 * seconds (design "Kai").
 */
export function DotFace({ shape, color, size, animated = true, ringed }: DotFaceProps) {
  const fill = DOT_COLORS[color];
  // The ring is the body let out twice, in its colour and then less far in the background's,
  // under the body itself. It needs room outside the face, so the drawing is that much larger.
  const unit = 100 / size;
  const room = ringed ? RING_GAP + RING_WIDTH : 0;
  const box = 100 + room * unit * 2;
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
      <Svg
        style={{ position: 'absolute', left: -room, top: -room }}
        width={size + room * 2}
        height={size + room * 2}
        viewBox={`${-room * unit} ${-room * unit} ${box} ${box}`}
      >
        {ringed ? <Body shape={shape} fill={fill} grow={room * unit} /> : null}
        {ringed ? <Body shape={shape} fill={colors.bg} grow={RING_GAP * unit} /> : null}
        <Body shape={shape} fill={fill} />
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
