import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { localeCookie, resolveLocale } from './i18n/locale';
import { backendRequest } from './features/job-runtime/backend';

export async function proxy(request: NextRequest) {
  if (process.env.BETA_INVITES_REQUIRED !== '1') return NextResponse.next();
  if (request.nextUrl.pathname === '/invite') return NextResponse.next();
  try {
    const session = await backendRequest('/api/session', { cookie: request.headers.get('cookie') ?? '' });
    if (session.ok) {
      const response = NextResponse.next();
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }
    if (session.status !== 401) throw new Error('Beta session check failed');
    const target = request.nextUrl.clone();
    target.pathname = '/invite';
    target.search = '';
    const editable = request.nextUrl.pathname === '/pdf-to-pptx' && request.nextUrl.searchParams.get('mode') === 'editable';
    target.searchParams.set('next', editable ? '/pdf-to-pptx?mode=editable' : request.nextUrl.pathname);
    const response = NextResponse.redirect(target);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch {
    const locale = resolveLocale(request.cookies.get(localeCookie)?.value);
    const message = locale === 'en' ? 'Beta access is temporarily unavailable.' : 'Dịch vụ beta tạm thời không khả dụng.';
    return new NextResponse(message, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}

export const config = {
  matcher: ['/((?!api/|_next/static/|_next/image|favicon.ico).*)'],
};
