/**
 * The bodies a dot can have, by the name saved with it (dots.shape), on a 100 × 100 grid; the
 * eyes are the same on all. Every part of a body runs clockwise, so overlapping parts fill as one.
 */
export const DOT_BODIES = {
  squircle: 'M50 8C84 8 92 16 92 50C92 84 84 92 50 92C16 92 8 84 8 50C8 16 16 8 50 8Z',
  circle: 'M6 50a44 44 0 1 1 88 0a44 44 0 1 1 -88 0Z',
  pill: 'M18 36A32 32 0 0 1 82 36V64A32 32 0 0 1 18 64Z',
  egg: 'M50 8C58.1 8 66.3 12.6 73 20.6C79.6 28.6 84.7 39.7 86 51C87.3 62.3 84.6 73.4 78 81.4C71.3 89.4 60.7 94 50 94C39.3 94 28.7 89.4 22 81.4C15.4 73.4 12.7 62.3 14 51C15.3 39.7 20.4 28.6 27 20.6C33.7 12.6 41.9 8 50 8Z',
  triangle:
    'M50 6C55.5 6 60.9 8 65.2 11.2C69.6 14.4 72.8 18.6 75.4 22.7C77.9 26.9 79.9 30.8 82 34.5C84.2 38.2 86.6 41.9 88.9 46.1C91.2 50.4 93.2 55.4 93.8 60.7C94.4 66.1 93.4 71.8 90.7 76.5C88 81.2 83.5 84.9 78.6 87.1C73.7 89.3 68.3 90 63.5 90.1C58.7 90.3 54.3 90 50 90C45.7 90 41.3 90.3 36.5 90.1C31.7 90 26.3 89.3 21.4 87.1C16.5 84.9 12 81.2 9.3 76.5C6.6 71.8 5.6 66.1 6.2 60.7C6.8 55.4 8.8 50.4 11.1 46.1C13.4 41.9 15.8 38.2 18 34.5C20.1 30.8 22.1 26.9 24.6 22.7C27.2 18.6 30.4 14.4 34.8 11.2C39.1 8 44.5 6 50 6Z',
  pentagon:
    'M40.3 12.1Q50 5 59.7 12.1L85.9 31.1Q95.7 38.2 91.9 49.6L81.9 80.4Q78.2 91.8 66.2 91.8L33.8 91.8Q21.8 91.8 18.1 80.4L8.1 49.6Q4.3 38.2 14.1 31.1Z',
  arch: 'M10 50C10 24 28 6 50 6C72 6 90 24 90 50V82Q90 94 78 94H22Q10 94 10 82Z',
  flower:
    'M30 24a20 20 0 1 1 40 0a20 20 0 1 1 -40 0ZM54.7 42a20 20 0 1 1 40 0a20 20 0 1 1 -40 0ZM45.3 71a20 20 0 1 1 40 0a20 20 0 1 1 -40 0ZM14.7 71a20 20 0 1 1 40 0a20 20 0 1 1 -40 0ZM5.3 42a20 20 0 1 1 40 0a20 20 0 1 1 -40 0ZM22 52a28 28 0 1 1 56 0a28 28 0 1 1 -56 0Z',
} as const;
export type DotShape = keyof typeof DOT_BODIES;

/** The shapes in the order they are offered. */
export const DOT_SHAPES = Object.keys(DOT_BODIES) as DotShape[];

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
  shape: shape in DOT_BODIES ? (shape as DotShape) : 'squircle',
  color: color in DOT_COLORS ? (color as DotColor) : 'lime',
});
