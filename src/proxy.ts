import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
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
    target.searchParams.set('next', request.nextUrl.pathname);
    const response = NextResponse.redirect(target);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch {
    return new NextResponse('Dịch vụ beta tạm thời không khả dụng.', {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}

export const config = {
  matcher: ['/((?!api/|_next/static/|_next/image|favicon.ico).*)'],
};
