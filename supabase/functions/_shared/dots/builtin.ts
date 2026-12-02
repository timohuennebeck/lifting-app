// The dot every account starts with has no name of its own until the user gives it one. Until
// then it goes by this in the user's language, as in the app (dots.json, builtin.name).
import type { AppLanguage } from '../plan-events.ts';

export const BUILTIN_DOT_NAME: Record<AppLanguage, string> = {
  en: 'Calories',
  de: 'Kalorien',
  'pt-PT': 'Calorias',
  'pt-BR': 'Calorias',
  ko: '칼로리',
  es: 'Calorías',
  fr: 'Calories',
};
