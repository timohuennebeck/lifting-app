/** A dot's body; the eyes are the same on both. */
export const DOT_SHAPES = ['squircle', 'flower'] as const;
export type DotShape = (typeof DOT_SHAPES)[number];

/** The colours a dot can have, by the name saved with it (dots.color). */
export const DOT_COLORS = {
  lime: '#dfff1f',
  amber: '#f9ad26',
  orange: '#ff7a1a',
  red: '#ed4042',
  pink: '#ff4fa3',
  purple: '#9b7bff',
  blue: '#3d8bff',
  sky: '#7cc7ff',
  teal: '#22c3b0',
  green: '#34d17a',
  brown: '#a0703f',
  white: '#f4f4f0',
} as const;
export type DotColor = keyof typeof DOT_COLORS;

export const DOT_COLOR_NAMES = Object.keys(DOT_COLORS) as DotColor[];

export interface DotLook {
  shape: DotShape;
  color: DotColor;
}

/** A new dot: the squircle in neon. */
export const DEFAULT_LOOK: DotLook = { shape: 'squircle', color: 'lime' };

/** Saved values as a look; one this version doesn't know falls back to the default. */
export const toLook = (shape: string, color: string): DotLook => ({
  shape: shape === 'flower' ? 'flower' : 'squircle',
  color: color in DOT_COLORS ? (color as DotColor) : 'lime',
});
