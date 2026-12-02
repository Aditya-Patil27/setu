import { NextResponse, type NextRequest } from 'next/server';

/**
 * HTTP Basic auth for the whole dashboard, server actions included (they POST
 * to page paths, which this matcher covers). Fails closed: with no credentials
 * configured every route answers 503 except the container health probe.
 */
export const config = { matcher: '/:path*' };

const encoder = new TextEncoder();

/** Constant-time string compare: digest both sides, then compare without early exit. */
async function safeEqual(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const x = new Uint8Array(da);
  const y = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

function parseBasic(header: string | null): { user: string; pass: string } | undefined {
  if (!header?.toLowerCase().startsWith('basic ')) return undefined;
  try {
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(header.slice(6).trim()), (c) => c.charCodeAt(0)),
    );
    const i = decoded.indexOf(':');
    if (i < 0) return undefined;
    return { user: decoded.slice(0, i), pass: decoded.slice(i + 1) };
  } catch {
    return undefined;
  }
}

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/health') return NextResponse.next();

  const user = process.env.DASHBOARD_USER;
  const password = process.env.DASHBOARD_PASSWORD;
  if (!user || !password) {
    return new NextResponse('dashboard login not configured', { status: 503 });
  }

  const given = parseBasic(request.headers.get('authorization'));
  // Evaluate both compares so timing does not reveal which half was wrong.
  const userOk = await safeEqual(given?.user ?? '', user);
  const passOk = await safeEqual(given?.pass ?? '', password);
  if (!given || !userOk || !passOk) {
    return new NextResponse('authentication required', {
      status: 401,
      headers: { 'www-authenticate': 'Basic realm="Setu dashboard", charset="UTF-8"' },
    });
  }
  return NextResponse.next();
}
