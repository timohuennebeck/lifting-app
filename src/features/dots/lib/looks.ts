/**
 * The bodies a dot can have, by the name saved with it (dots.shape), on a 100 × 100 grid; the
 * eyes are the same on all. Every part of a body runs clockwise, so overlapping parts fill as one.
 */
export const DOT_BODIES = {
  squircle: 'M50 8C84 8 92 16 92 50C92 84 84 92 50 92C16 92 8 84 8 50C8 16 16 8 50 8Z',
  circle: 'M6 50a44 44 0 1 1 88 0a44 44 0 1 1 -88 0Z',
  pill: 'M18 36A32 32 0 0 1 82 36V64A32 32 0 0 1 18 64Z',
  egg: 'M50 8C57.7 8 67 13.4 73 20.6C79 27.8 85.2 40.9 86 51C86.8 61.1 84 74.2 78 81.4C72 88.6 59.3 94 50 94C40.7 94 28 88.6 22 81.4C16 74.2 13.2 61.1 14 51C14.8 40.9 21 27.8 27 20.6C33 13.4 42.3 8 50 8Z',
  triangle:
    'M50 6C57 6 65.7 11.9 71 16.6C76.3 21.4 78.5 28.4 82 34.5C85.5 40.6 90.6 46 92 53C93.4 60 94.2 70.4 90.7 76.5C87.2 82.6 77.8 87.1 71 89.4C64.2 91.6 57 90 50 90C43 90 35.8 91.6 29 89.4C22.2 87.1 12.8 82.6 9.3 76.5C5.8 70.4 6.6 60 8 53C9.4 46 14.5 40.6 18 34.5C21.5 28.4 23.7 21.4 29 16.6C34.3 11.9 43 6 50 6Z',
  pentagon:
    'M40.3 12.1Q50 5 59.7 12.1L85.9 31.1Q95.7 38.2 91.9 49.6L81.9 80.4Q78.2 91.8 66.2 91.8L33.8 91.8Q21.8 91.8 18.1 80.4L8.1 49.6Q4.3 38.2 14.1 31.1Z',
  arch: 'M10 50C10 24 28 6 50 6C72 6 90 24 90 50V82Q90 94 78 94H22Q10 94 10 82Z',
  dome: 'M6 66C6 38 26 18 50 18C74 18 94 38 94 66V70Q94 82 82 82H18Q6 82 6 70Z',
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
