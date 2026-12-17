import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId) {
      return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });
    }

    const body = await req.json();
    const { holdId, utr, paymentStatus = 'ADVANCE_PAID' } = body;

    if (!holdId) {
      return NextResponse.json({ success: false, message: 'Missing hold ID.' }, { status: 400 });
    }

    // Mock hold fallback
    if (String(holdId).startsWith('HOLD-')) {
      return NextResponse.json({ success: true, isLocalMock: true });
    }

    const now = new Date();
    const held = await prisma.booking.findUnique({ where: { id: holdId } });

    if (!held || held.playerId !== payload.userId) {
      return NextResponse.json(
        { success: false, message: 'Reservation not found or already released.' },
        { status: 404 }
      );
    }

    if (held.status !== 'HELD') {
      return NextResponse.json(
        { success: false, message: `Booking is already ${held.status.toLowerCase()}.` },
        { status: 409 }
      );
    }

    if (held.holdExpiresAt && held.holdExpiresAt <= now) {
      await prisma.booking.delete({ where: { id: holdId } }).catch(() => {});
      return NextResponse.json(
        { success: false, expired: true, message: 'Your 5-minute checkout hold expired. Please select the slot again.' },
        { status: 410 }
      );
    }

    // Prevent duplicate 12-digit UTR reuse across confirmed bookings
    if (utr && /^\d{12}$/.test(String(utr).trim())) {
      const duplicateUtr = await prisma.booking.findFirst({
        where: {
          utr: String(utr).trim(),
          id: { not: holdId },
          status: { in: ['CONFIRMED', 'COMPLETED'] },
        },
      });
      if (duplicateUtr) {
        return NextResponse.json(
          { success: false, message: 'This UPI UTR / Transaction ID has already been used for another booking.' },
          { status: 409 }
        );
      }
    }

    const confirmed = await prisma.booking.update({
      where: { id: holdId },
      data: {
        status: 'CONFIRMED',
        holdExpiresAt: null,
        utr: utr || 'UPI-REF-AUTO',
        paymentStatus,
      },
    });

    return NextResponse.json({
      success: true,
      booking: confirmed,
    });
  } catch (error) {
    console.error('Error in POST /api/bookings/confirm:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to confirm booking.' },
      { status: 500 }
    );
  }
}
