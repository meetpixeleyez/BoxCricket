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
    if (!payload?.userId || (payload.role !== 'OWNER' && payload.role !== 'ADMIN')) {
      return NextResponse.json({ success: false, message: 'Owner access required' }, { status: 403 });
    }

    const body = await req.json();
    const {
      boxId,
      groundId,
      date,
      startTime,
      endTime,
      totalAmount,
      advanceAmount,
      balanceAmount,
      playerName,
      playerPhone,
      paymentMode = 'CASH',
      notes,
    } = body;

    if (!boxId || !groundId || !date || !startTime || !endTime || !playerName) {
      return NextResponse.json({ success: false, message: 'Missing required booking fields' }, { status: 400 });
    }

    const id = `BK-OFF-${Date.now().toString().slice(-6)}`;
    const paymentStatus =
      Number(balanceAmount) <= 0
        ? 'FULLY_PAID'
        : Number(advanceAmount) > 0
        ? 'ADVANCE_PAID'
        : 'UNPAID';

    const booking = await prisma.booking.create({
      data: {
        id,
        boxId,
        groundId,
        playerId: payload.userId,
        date,
        startTime,
        endTime,
        totalAmount: Number(totalAmount) || 0,
        advanceAmount: Number(advanceAmount) || 0,
        balanceAmount: Number(balanceAmount) || 0,
        paymentStatus,
        status: 'CONFIRMED',
        refundPolicySnapshot: [],
        utr: paymentMode === 'UPI' ? 'UPI-OFFLINE-COLLECT' : 'CASH-AT-TURF',
        advanceVerified: true,
        bookingSource: 'OFFLINE',
        paymentMode,
        offlinePlayerName: playerName,
        offlinePlayerPhone: playerPhone || '',
        notes: notes || null,
      },
    });

    const block = await prisma.boxBlock.create({
      data: {
        boxId,
        groundId,
        date,
        startTime,
        endTime,
        reason: `Offline Walk-in: ${playerName} (${playerPhone || ''})`,
      },
    });

    return NextResponse.json({ success: true, booking, block });
  } catch (error) {
    console.error('Error in POST /api/bookings/offline:', error);
    return NextResponse.json({ success: false, message: 'Failed to create offline booking' }, { status: 500 });
  }
}
