export type Locale = 'vi' | 'en';
export const localeCookie = 'mediakit_locale';

export function resolveLocale(value: string | undefined): Locale {
  return value === 'en' ? 'en' : 'vi';
}
