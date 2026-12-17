import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Please sign in to book a slot.' }, { status: 401 });
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId) {
      return NextResponse.json({ success: false, message: 'Invalid session. Please sign in again.' }, { status: 401 });
    }

    const body = await req.json();
    const {
      boxId,
      groundId,
      date,
      startTime,
      endTime,
      totalAmount,
      advanceAmount = 0,
      balanceAmount = 0,
      refundPolicySnapshot = [],
    } = body;

    if (!boxId || !groundId || !date || !startTime || !endTime) {
      return NextResponse.json(
        { success: false, message: 'Missing slot details.' },
        { status: 400 }
      );
    }

    // Server-side past-date / past-slot guard (IST / Asia/Kolkata)
    const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const todayIst = `${nowIst.getFullYear()}-${String(nowIst.getMonth() + 1).padStart(2, '0')}-${String(nowIst.getDate()).padStart(2, '0')}`;
    if (date < todayIst) {
      return NextResponse.json(
        { success: false, message: 'Cannot book a slot for a past date.' },
        { status: 400 }
      );
    }
    if (date === todayIst) {
      const [sh, sm] = String(startTime).split(':').map(Number);
      const slotStartMins = (sh === 0 ? 24 : sh || 0) * 60 + (sm || 0);
      const nowMins = nowIst.getHours() * 60 + nowIst.getMinutes();
      if (slotStartMins <= nowMins) {
        return NextResponse.json(
          { success: false, message: 'This slot time has already passed for today.' },
          { status: 400 }
        );
      }
    }

    const now = new Date();
    const holdExpiresAt = new Date(now.getTime() + 5 * 60 * 1000); // 5-minute checkout hold

    // Ensure referenced ground & box exist in DB (auto-skip if mock-only ID)
    const boxRecord = await prisma.box.findUnique({ where: { id: boxId } });
    if (!boxRecord) {
      // Fallback for non-DB mock boxes: return synthetic hold so UI continues smoothly
      return NextResponse.json({
        success: true,
        isLocalMock: true,
        holdId: `HOLD-${Date.now()}`,
        holdExpiresAt: holdExpiresAt.toISOString(),
      });
    }

    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Purge expired holds first
        await tx.booking.deleteMany({
          where: {
            boxId,
            date,
            status: 'HELD',
            holdExpiresAt: { lte: now },
          },
        });

        // 2. Check overlapping CONFIRMED / COMPLETED / active HELD bookings
        const overlappingBooking = await tx.booking.findFirst({
          where: {
            boxId,
            date,
            status: { in: ['CONFIRMED', 'COMPLETED', 'HELD'] },
            AND: [
              { startTime: { lt: endTime } },
              { endTime: { gt: startTime } },
            ],
          },
        });

        if (overlappingBooking) {
          return { conflict: true as const, reason: overlappingBooking.status === 'HELD' ? 'Another player is currently checking out this slot. Please try another slot or wait a few minutes.' : 'This slot was just booked by another player!' };
        }

        // 3. Check overlapping offline/maintenance blocks
        const overlappingBlock = await tx.boxBlock.findFirst({
          where: {
            boxId,
            date,
            AND: [
              { startTime: { lt: endTime } },
              { endTime: { gt: startTime } },
            ],
          },
        });

        if (overlappingBlock) {
          return { conflict: true as const, reason: `Slot blocked: ${overlappingBlock.reason}` };
        }

        // 4. Create 5-minute HELD booking atomically
        const holdId = `BK-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
        const held = await tx.booking.create({
          data: {
            id: holdId,
            boxId,
            groundId,
            playerId: payload.userId,
            date,
            startTime,
            endTime,
            totalAmount: Number(totalAmount) || 0,
            advanceAmount: Number(advanceAmount) || 0,
            balanceAmount: Number(balanceAmount) || 0,
            paymentStatus: 'UNPAID',
            status: 'HELD',
            holdExpiresAt,
            refundPolicySnapshot: Array.isArray(refundPolicySnapshot) ? refundPolicySnapshot : [],
          },
        });

        return { conflict: false as const, booking: held };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    if (result.conflict) {
      return NextResponse.json(
        { success: false, message: result.reason },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      holdId: result.booking.id,
      holdExpiresAt: holdExpiresAt.toISOString(),
    });
  } catch (error: any) {
    // Handle PostgreSQL serialization failure (P2034) as 409 Conflict
    if (error?.code === 'P2034') {
      return NextResponse.json(
        { success: false, message: 'Another player just reserved this slot! Please pick another slot.' },
        { status: 409 }
      );
    }
    console.error('Error in POST /api/bookings/hold:', error);
    return NextResponse.json(
      { success: false, message: 'Could not reserve slot. Please try again.' },
      { status: 500 }
    );
  }
}
