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
    const { holdId, holdIds, utr, paymentStatus = 'ADVANCE_PAID' } = body;

    const targetHoldIds: string[] = Array.isArray(holdIds) && holdIds.length > 0
      ? holdIds.filter((id: any) => typeof id === 'string' && id.trim())
      : holdId
      ? [holdId]
      : [];

    if (targetHoldIds.length === 0) {
      return NextResponse.json({ success: false, message: 'Missing hold ID.' }, { status: 400 });
    }

    const now = new Date();
    const heldList = await prisma.booking.findMany({
      where: { id: { in: targetHoldIds } },
    });

    if (heldList.length !== targetHoldIds.length || heldList.some((h) => h.playerId !== payload.userId)) {
      return NextResponse.json(
        { success: false, message: 'Reservation not found or already released.' },
        { status: 404 }
      );
    }

    const nonHeld = heldList.find((h) => h.status !== 'HELD');
    if (nonHeld) {
      return NextResponse.json(
        { success: false, message: `Booking is already ${nonHeld.status.toLowerCase()}.` },
        { status: 409 }
      );
    }

    const hasExpired = heldList.some((h) => h.holdExpiresAt && h.holdExpiresAt <= now);
    if (hasExpired) {
      await prisma.booking.deleteMany({ where: { id: { in: targetHoldIds }, status: 'HELD' } }).catch(() => {});
      return NextResponse.json(
        { success: false, expired: true, message: 'Your 5-minute checkout hold expired. Please select the slot again.' },
        { status: 410 }
      );
    }

    const cleanedUtr = utr ? String(utr).trim().replace(/\D/g, '') : '';
    const requiresAdvanceUtr = heldList.some((h) => h.advanceAmount > 0);
    if (requiresAdvanceUtr && cleanedUtr.length !== 12) {
      return NextResponse.json(
        { success: false, message: 'A valid 12-digit UPI UTR / Transaction ID is required to confirm advance payment.' },
        { status: 400 }
      );
    }

    // Prevent duplicate 12-digit UTR reuse across other confirmed bookings
    if (cleanedUtr.length === 12) {
      const duplicateUtr = await prisma.booking.findFirst({
        where: {
          utr: cleanedUtr,
          id: { notIn: targetHoldIds },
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

    const confirmedList = await prisma.$transaction(
      targetHoldIds.map((id) => {
        const heldItem = heldList.find((h) => h.id === id)!;
        const derivedPaymentStatus =
          heldItem.advanceAmount <= 0
            ? 'UNPAID'
            : heldItem.balanceAmount <= 0
            ? 'FULLY_PAID'
            : 'ADVANCE_PAID';
        return prisma.booking.update({
          where: { id },
          data: {
            status: 'CONFIRMED',
            holdExpiresAt: null,
            utr: cleanedUtr || null,
            paymentStatus: derivedPaymentStatus,
          },
        });
      })
    );

    return NextResponse.json({
      success: true,
      booking: confirmedList[0],
      bookings: confirmedList,
    });
  } catch (error) {
    console.error('Error in POST /api/bookings/confirm:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to confirm booking.' },
      { status: 500 }
    );
  }
}
