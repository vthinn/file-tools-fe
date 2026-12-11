'use client';

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { translateMessage } from './messages';
import type { Locale } from './locale';

const LocaleContext = createContext<Locale>('vi');

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLanguage() {
  const locale = useContext(LocaleContext);
  return { locale, m: (message: string) => translateMessage(locale, message), t: (vi: string, en: string) => locale === 'en' ? en : vi };
}
