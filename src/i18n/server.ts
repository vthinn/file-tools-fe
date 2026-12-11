import { cookies } from 'next/headers';
import { localeCookie, resolveLocale } from './locale';

export async function getLocale() {
  return resolveLocale((await cookies()).get(localeCookie)?.value);
}
