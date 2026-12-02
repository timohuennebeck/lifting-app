import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect, Text } from 'react-native-svg';

import { colors } from '@/shared/lib/theme';

interface IconDef {
  viewBox: string;
  render: (color: string) => ReactNode;
}

const stroke = (d: string, width = 2) =>
  function StrokePath(color: string) {
    return (
      <Path
        d={d}
        stroke={color}
        strokeWidth={width}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };

/** Circular arrow around "10": back (counter-clockwise) or forward, as in video players. */
const seek = (forward: boolean) =>
  function SeekIcon(color: string) {
    return (
      <>
        <Path
          d={
            forward
              ? 'M12 5A8 8 0 1 0 19.52 10.26M9.5 2.5L12 5 9.5 7.5'
              : 'M12 5A8 8 0 1 1 4.48 10.26M14.5 2.5L12 5l2.5 2.5'
          }
          stroke={color}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Text
          x={12}
          y={15.9}
          fill={color}
          fontSize={7.5}
          fontFamily="Inter_700Bold"
          textAnchor="middle"
        >
          10
        </Text>
      </>
    );
  };

// Icon set traced from the Loqqa design file.
const ICONS = {
  'chevron-left': { viewBox: '0 0 10 16', render: stroke('M8 2L2 8l6 6', 2.8) },
  'chevron-right': { viewBox: '0 0 10 16', render: stroke('M2 2l6 6-6 6', 2.8) },
  'chevron-down': { viewBox: '0 0 14 14', render: stroke('M3 5.5l4 4 4-4') },
  close: { viewBox: '0 0 14 14', render: stroke('M2.5 2.5l9 9M11.5 2.5l-9 9', 2.2) },
  check: { viewBox: '0 0 14 14', render: stroke('M3 7.5l2.5 2.5L11 4.5', 2.4) },
  // Lighter tick for large sizes (the keypad's confirm key).
  'check-thin': { viewBox: '0 0 14 14', render: stroke('M3 7.5l2.5 2.5L11 4.5', 1.5) },
  plus: { viewBox: '0 0 14 14', render: stroke('M7 1v12M1 7h12', 2.2) },
  minus: { viewBox: '0 0 14 14', render: stroke('M2 7h10', 2.2) },
  'plus-minus': { viewBox: '0 0 16 16', render: stroke('M8 2v7M4.5 5.5h7M4.5 13h7', 2.2) },
  'arrow-right': { viewBox: '0 0 18 16', render: stroke('M1 8h15M10 2l6 6-6 6', 2.2) },
  'arrow-up': { viewBox: '0 0 16 16', render: stroke('M8 13V3M3.5 7.5L8 3l4.5 4.5', 2.2) },
  'arrow-down': { viewBox: '0 0 16 16', render: stroke('M8 3v10M3.5 8.5L8 13l4.5-4.5', 2.2) },
  upload: { viewBox: '0 0 16 16', render: stroke('M8 10.5V2M4.5 5.5L8 2l3.5 3.5M2.5 14h11', 2) },
  download: { viewBox: '0 0 16 16', render: stroke('M8 2v8.5M4.5 7L8 10.5 11.5 7M2.5 14h11', 2) },
  // Opens something outside the app (e.g. the store's subscription page).
  'arrow-up-right': { viewBox: '0 0 16 16', render: stroke('M4.5 11.5l7-7M6 4.5h5.5V10', 1.8) },
  // Swapping an exercise (or a file) for another: an arrow up beside an arrow down.
  swap: {
    viewBox: '0 0 14 14',
    render: stroke('M4.5 12.5v-10M2 5l2.5-2.5L7 5M9.5 1.5v10M7 9l2.5 2.5L12 9', 1.6),
  },
  refresh: { viewBox: '0 0 14 14', render: stroke('M12 7a5 5 0 1 1-1.5-3.6M12 1.5v3h-3', 1.6) },
  // Two chain links: exercises done back to back (a superset).
  link: {
    viewBox: '0 0 14 14',
    render: stroke(
      'M6 8a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.9.9M8 6a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.9-.9',
      1.8,
    ),
  },
  // A password shown or hidden.
  eye: {
    viewBox: '0 0 20 20',
    render: stroke(
      'M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6zM10 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
      1.6,
    ),
  },
  'eye-off': {
    viewBox: '0 0 20 20',
    render: stroke(
      'M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6zM10 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 3l14 14',
      1.6,
    ),
  },
  // A camera body with its lens (the "camera" icon is the viewfinder frame).
  'photo-camera': {
    viewBox: '0 0 22 18',
    render: (c) => (
      <>
        <Path
          d="M2 6a2.5 2.5 0 0 1 2.5-2.5h2.2L8.1 1.5h5.8l1.4 2h2.2A2.5 2.5 0 0 1 20 6v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 2 13.5z"
          stroke={c}
          strokeWidth={1.8}
          strokeLinejoin="round"
          fill="none"
        />
        <Circle cx={11} cy={9.6} r={3.3} stroke={c} strokeWidth={1.8} fill="none" />
      </>
    ),
  },
  mic: {
    viewBox: '0 0 16 22',
    render: (c) => (
      <>
        <Rect x={4.5} y={1} width={7} height={12} rx={3.5} fill={c} />
        <Path
          d="M1.5 10a6.5 6.5 0 0 0 13 0M8 16.5V21"
          stroke={c}
          strokeWidth={2}
          strokeLinecap="round"
          fill="none"
        />
      </>
    ),
  },
  // The microphone struck through: no access to it.
  'mic-off': {
    viewBox: '0 0 16 22',
    render: (c) => (
      <>
        <Rect x={4.5} y={1} width={7} height={12} rx={3.5} fill={c} />
        <Path
          d="M1.5 10a6.5 6.5 0 0 0 13 0M8 16.5V21M1 2.5l14 16"
          stroke={c}
          strokeWidth={2}
          strokeLinecap="round"
          fill="none"
        />
      </>
    ),
  },
  stop: {
    viewBox: '0 0 14 14',
    render: (c) => <Rect x={2} y={2} width={10} height={10} rx={1.5} fill={c} />,
  },
  // The coach's earlier chats.
  clock: {
    viewBox: '0 0 18 18',
    render: (c) => (
      <>
        <Circle cx={9} cy={9} r={6.5} stroke={c} strokeWidth={1.8} fill="none" />
        <Path
          d="M9 5.5V9l2.5 1.5"
          stroke={c}
          strokeWidth={1.8}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  // An alarm clock: what a coach does by itself at a set time (its routines).
  alarm: {
    viewBox: '0 0 16 16',
    render: (c) => (
      <>
        <Circle cx={8} cy={8.8} r={5.4} stroke={c} strokeWidth={1.6} fill="none" />
        <Path
          d="M8 6.2v2.6l1.8 1.1M2.4 3.6l2-1.7M13.6 3.6l-2-1.7M4.4 13.5l-1 1.2M11.6 13.5l1 1.2"
          stroke={c}
          strokeWidth={1.6}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  search: {
    viewBox: '0 0 16 16',
    render: (c) => (
      <>
        <Circle cx={7} cy={7} r={5.2} stroke={c} strokeWidth={1.8} fill="none" />
        <Path d="M11 11l3.5 3.5" stroke={c} strokeWidth={1.8} strokeLinecap="round" />
      </>
    ),
  },
  settings: {
    viewBox: '0 0 20 20',
    render: (c) => (
      <>
        <Circle
          cx={10}
          cy={10}
          r={7.2}
          stroke={c}
          strokeWidth={3.4}
          strokeDasharray="2.83 2.83"
          fill="none"
        />
        <Circle cx={10} cy={10} r={5.2} stroke={c} strokeWidth={2} fill="none" />
      </>
    ),
  },
  // A tile with today's date (weight history), in the same box as the scale. The date is
  // centred in the tile.
  calendar: {
    viewBox: '0 0 20 20',
    render: (c) => (
      <>
        <Rect
          x={2.2}
          y={2.2}
          width={15.6}
          height={15.6}
          rx={4.4}
          stroke={c}
          strokeWidth={1.8}
          fill="none"
        />
        <Text
          x={10}
          y={13.2}
          fill={c}
          fontSize={8.8}
          fontFamily="Inter_600SemiBold"
          textAnchor="middle"
        >
          {new Date().getDate()}
        </Text>
      </>
    ),
  },
  // Bathroom scale: the weight history in the top bar.
  scale: {
    viewBox: '0 0 20 20',
    render: (c) => (
      <>
        <Rect
          x={2.2}
          y={2.2}
          width={15.6}
          height={15.6}
          rx={4.4}
          stroke={c}
          strokeWidth={1.8}
          fill="none"
        />
        <Path
          d="M5.6 9.8a4.4 4.4 0 0 1 8.8 0zM10 9.8l1.6-2.6"
          stroke={c}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </>
    ),
  },
  // Zigzag arrows for a trend that went down or up.
  'trend-down': {
    viewBox: '0 0 14 8',
    render: stroke('M.8.8l4.6 4.4 3-3 4.6 4.6M8.6 7.1h4.6V2.5', 1.5),
  },
  'trend-up': {
    viewBox: '0 0 14 8',
    render: stroke('M.8 7.2l4.6-4.4 3 3L13 1.2M8.6.9h4.6v4.6', 1.5),
  },
  timer: {
    viewBox: '0 0 16 18',
    render: (c) => (
      <>
        <Circle cx={8} cy={10.5} r={6.5} fill={c} />
        <Rect x={6} y={0.5} width={4} height={2.5} rx={1} fill={c} />
        <Path d="M8 7v3.5" stroke={colors.bg} strokeWidth={1.8} strokeLinecap="round" />
      </>
    ),
  },
  dumbbell: {
    viewBox: '0 0 18 14',
    render: (c) => (
      <>
        <Rect x={1} y={3} width={3.5} height={8} rx={1} fill={c} />
        <Rect x={13.5} y={3} width={3.5} height={8} rx={1} fill={c} />
        <Rect x={4.5} y={6} width={9} height={2} fill={c} />
      </>
    ),
  },
  star: {
    viewBox: '0 0 14 14',
    render: (c) => (
      <Path
        d="M7 1.8l1.6 3.3 3.6.5-2.6 2.5.6 3.6L7 10l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z"
        fill={c}
        stroke={c}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    ),
  },
  play: {
    viewBox: '0 0 14 14',
    render: (c) => (
      <Path
        d="M5.2 3.9l5.6 3.1-5.6 3.1z"
        fill={c}
        stroke={c}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
    ),
  },
  camera: {
    viewBox: '0 0 22 22',
    render: stroke(
      'M2 7V4a2 2 0 0 1 2-2h3M15 2h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M7 20H4a2 2 0 0 1-2-2v-3M6 11h10',
      2.2,
    ),
  },
  image: {
    viewBox: '0 0 20 18',
    render: (c) => (
      <>
        <Rect x={1} y={1} width={18} height={16} rx={3} stroke={c} strokeWidth={1.6} fill="none" />
        <Path
          d="M1 13l5-5 4 4 3-3 6 6"
          stroke={c}
          strokeWidth={1.6}
          fill="none"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  // A spreadsheet: a header row over two columns.
  table: {
    viewBox: '0 0 18 18',
    render: (c) => (
      <>
        <Rect
          x={1.5}
          y={1.5}
          width={15}
          height={15}
          rx={3}
          stroke={c}
          strokeWidth={1.6}
          fill="none"
        />
        <Path d="M1.5 6.5h15M1.5 11.5h15M7 6.5v10" stroke={c} strokeWidth={1.6} fill="none" />
      </>
    ),
  },
  // A page with lines of text: the exercise's technique and history.
  page: {
    viewBox: '0 0 14 14',
    render: (c) => (
      <>
        <Rect
          x={2.5}
          y={1.25}
          width={9}
          height={11.5}
          rx={2.4}
          stroke={c}
          strokeWidth={1.6}
          fill="none"
        />
        <Path
          d="M5 4.6h4M5 7h4M5 9.4h2.2"
          stroke={c}
          strokeWidth={1.6}
          strokeLinecap="round"
          fill="none"
        />
      </>
    ),
  },
  // The "i" alone, for a round button that is its circle.
  'info-glyph': {
    viewBox: '0 0 14 14',
    render: (c) => (
      <>
        <Path d="M7 6.2v5" stroke={c} strokeWidth={2.2} strokeLinecap="round" />
        <Circle cx={7} cy={3.2} r={1.35} fill={c} />
      </>
    ),
  },
  'replay-10': { viewBox: '0 0 24 24', render: seek(false) },
  'forward-10': { viewBox: '0 0 24 24', render: seek(true) },
  target: {
    viewBox: '0 0 14 14',
    render: (c) => (
      <>
        <Circle cx={7} cy={7} r={5.5} fill="none" stroke={c} strokeWidth={1.6} />
        <Circle cx={7} cy={7} r={2.2} fill={c} />
      </>
    ),
  },
  backspace: {
    viewBox: '0 0 24 18',
    render: (c) => (
      <>
        <Path
          d="M8 1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H8L1 9z"
          fill="none"
          stroke={c}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <Path d="M11 6l6 6M17 6l-6 6" stroke={c} strokeWidth={1.8} strokeLinecap="round" />
      </>
    ),
  },
  // Keyboard with a chevron underneath: hide the keypad (like iOS' keyboard.chevron.compact.down).
  'keyboard-hide': {
    viewBox: '0 0 24 22',
    render: (c) => (
      <>
        <Rect
          x={1.5}
          y={1}
          width={21}
          height={13}
          rx={2.5}
          fill="none"
          stroke={c}
          strokeWidth={1.6}
        />
        <Path
          d="M5.5 5h1M9 5h1M12.5 5h1M16 5h1M5.5 8.5h1M9 8.5h1M12.5 8.5h1M16 8.5h1M8.5 11h7"
          stroke={c}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <Path
          d="M9 17.5l3 2.5 3-2.5"
          fill="none"
          stroke={c}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  more: {
    viewBox: '0 0 18 4',
    render: (c) => (
      <>
        <Circle cx={2} cy={2} r={2} fill={c} />
        <Circle cx={9} cy={2} r={2} fill={c} />
        <Circle cx={16} cy={2} r={2} fill={c} />
      </>
    ),
  },
  'more-vertical': {
    viewBox: '0 0 4 18',
    render: (c) => (
      <>
        <Circle cx={2} cy={2} r={2} fill={c} />
        <Circle cx={2} cy={9} r={2} fill={c} />
        <Circle cx={2} cy={16} r={2} fill={c} />
      </>
    ),
  },
  // A phone, for "Device language".
  phone: {
    viewBox: '0 0 16 16',
    render: (c) => (
      <>
        <Rect
          x={3.8}
          y={1.2}
          width={8.4}
          height={13.6}
          rx={2.2}
          stroke={c}
          strokeWidth={1.6}
          fill="none"
        />
        <Path d="M6.8 12h2.4" stroke={c} strokeWidth={1.6} strokeLinecap="round" />
      </>
    ),
  },
  pencil: { viewBox: '0 0 16 16', render: stroke('M11 2l3 3-8.5 8.5L2 14l.5-3.5z', 1.6) },
  // Padlock: shackle on top of a rounded body.
  lock: {
    viewBox: '0 0 18 20',
    render: (c) => (
      <>
        <Path
          d="M5.2 8.8V6a3.8 3.8 0 0 1 7.6 0v2.8"
          stroke={c}
          strokeWidth={1.8}
          fill="none"
          strokeLinecap="round"
        />
        <Rect x={1.8} y={8.8} width={14.4} height={10} rx={2.6} fill={c} />
      </>
    ),
  },
  // Scalloped seal with a check cut out of it, as in "verified" badges.
  verified: {
    viewBox: '0 0 24 24',
    render: (c) => (
      <>
        <Circle cx={12} cy={12} r={9} fill={c} />
        {Array.from({ length: 8 }, (_, i) => (
          <Circle
            key={i}
            cx={12 + 7.8 * Math.cos((i * Math.PI) / 4)}
            cy={12 + 7.8 * Math.sin((i * Math.PI) / 4)}
            r={3.6}
            fill={c}
          />
        ))}
        <Path
          d="M7.9 12.3l2.8 2.8 5.5-5.7"
          stroke={colors.bg}
          strokeWidth={2.3}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

export function Icon({ name, size = 16, color = colors.fg }: IconProps) {
  const icon: IconDef = ICONS[name];
  const [, , w, h] = icon.viewBox.split(' ').map(Number);
  return (
    <Svg width={size} height={(size * h) / w} viewBox={icon.viewBox}>
      {icon.render(color)}
    </Svg>
  );
}
