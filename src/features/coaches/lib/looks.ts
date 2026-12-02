/** A coach's body; the eyes are the same on both. */
export const COACH_SHAPES = ['squircle', 'flower'] as const;
export type CoachShape = (typeof COACH_SHAPES)[number];

/** The colours a coach can have, by the name saved with it (coaches.color). */
export const COACH_COLORS = {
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
export type CoachColor = keyof typeof COACH_COLORS;

export const COACH_COLOR_NAMES = Object.keys(COACH_COLORS) as CoachColor[];

export interface CoachLook {
  shape: CoachShape;
  color: CoachColor;
}

/** A new coach: the squircle in neon. */
export const DEFAULT_LOOK: CoachLook = { shape: 'squircle', color: 'lime' };

/** Saved values as a look; one this version doesn't know falls back to the default. */
export const toLook = (shape: string, color: string): CoachLook => ({
  shape: shape === 'flower' ? 'flower' : 'squircle',
  color: color in COACH_COLORS ? (color as CoachColor) : 'lime',
});
