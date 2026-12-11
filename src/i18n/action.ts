'use server';

import { cookies } from 'next/headers';
import { localeCookie } from './locale';

export async function setLocale(value: string) {
  if (value !== 'vi' && value !== 'en') return;
  (await cookies()).set(localeCookie, value, {
    path: '/', sameSite: 'lax', httpOnly: true, maxAge: 60 * 60 * 24 * 365,
  });
}
