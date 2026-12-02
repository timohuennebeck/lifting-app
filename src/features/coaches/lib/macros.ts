import type { Macros } from './blocks';

/**
 * Energy and the three macros in the order and colours the chat shows them; `dark` is the part
 * eaten before an answer in "Fehlt noch".
 */
export const MACROS = [
  { key: 'kcal', color: '#f9ad26', dark: '#7a5a1f' },
  { key: 'protein', color: '#dfff1f', dark: '#5f6a12' },
  { key: 'carbs', color: '#5aa9ff', dark: '#24476e' },
  { key: 'fat', color: '#ff6fae', dark: '#6e2f4b' },
] as const satisfies readonly { key: keyof Macros; color: string; dark: string }[];

export type MacroKey = (typeof MACROS)[number]['key'];

/** A value's share of its target as a width, from 0 to 100 %. */
export const shareOf = (value: number, target: number) =>
  target > 0 ? Math.min(100, Math.max(0, (value / target) * 100)) : 0;
