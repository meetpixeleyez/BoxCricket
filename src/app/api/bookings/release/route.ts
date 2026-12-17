import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: true });
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId) {
      return NextResponse.json({ success: true });
    }

    const rawBody = await req.text();
    let holdId: string | undefined;
    try {
      const parsed = JSON.parse(rawBody || '{}');
      holdId = parsed.holdId;
    } catch {
      holdId = undefined;
    }

    if (!holdId || String(holdId).startsWith('HOLD-')) {
      return NextResponse.json({ success: true });
    }

    await prisma.booking.deleteMany({
      where: {
        id: holdId,
        playerId: payload.userId,
        status: 'HELD',
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in POST /api/bookings/release:', error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
