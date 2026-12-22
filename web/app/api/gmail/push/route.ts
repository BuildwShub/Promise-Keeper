import { NextResponse } from 'next/server';
import { adminClient } from '@/lib/supabase';
import { secretMatches } from '@/lib/guard';
import { handlePush } from '@/lib/intake';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Gmail push notifications arrive here from a Pub/Sub push subscription.
 * Subscription endpoint: https://<site>/api/gmail/push?token=<CRON_SECRET>
 * Body: { message: { data: base64('{"emailAddress":"...","historyId":"..."}') } }
 * It only enqueues message ids; the sweep (or the next push) processes them.
 * Every delivery is acked, even a failed one: Pub/Sub redelivers non-2xx responses, which once used up the hosting CPU
 * quota. The 5-minute sweep picks up anything a failed push missed.
 */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get('token');
  // Pub/Sub may rewrite %2B to a bare "+" (read as a space) or encode the token a second time. Accept those forms too.
  const candidates = new Set<string>();
  if (token) {
    candidates.add(token);
    candidates.add(token.replace(/ /g, '+'));
    try { const d = decodeURIComponent(token); candidates.add(d); candidates.add(d.replace(/ /g, '+')); } catch { /* not double-encoded */ }
  }
  if (![...candidates].some((c) => secretMatches(c))) {
    // Shape only, never the value: helps diagnose how the subscription encodes the token.
    console.warn('push token rejected', { length: token?.length ?? 0, hasPercent: !!token?.includes('%'), hasSpace: !!token?.includes(' '), hasPlus: !!token?.includes('+') });
    return new NextResponse(null, { status: 204 }); // nothing is processed
  }
  try {
    // A message we cannot read is acked (204) so Pub/Sub does not redeliver it forever.
    let data: { emailAddress?: string; historyId?: string | number };
    try {
      const body = await req.json();
      data = JSON.parse(Buffer.from(String(body?.message?.data ?? ''), 'base64').toString('utf8'));
    } catch {
      return new NextResponse(null, { status: 204 });
    }
    if (!data.emailAddress || !data.historyId) return new NextResponse(null, { status: 204 });
    const r = await handlePush(adminClient(), String(data.emailAddress), String(data.historyId));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error('push failed', String((e as Error).message ?? e).slice(0, 200));
    return new NextResponse(null, { status: 204 });
  }
}
