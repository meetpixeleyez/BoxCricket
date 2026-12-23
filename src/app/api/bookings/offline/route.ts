import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { bookingOverlapsRange, timeRangesOverlap } from '@/lib/dateUtils';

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
      segments,
      totalAmount,
      advanceAmount,
      balanceAmount,
      playerName,
      playerPhone,
      paymentMode = 'CASH',
      notes,
    } = body;

    const targetSegments: Array<{ startTime: string; endTime: string }> =
      Array.isArray(segments) && segments.length > 0
        ? segments
            .map((seg: any) => ({
              startTime: String(seg.startTime || ''),
              endTime: String(seg.endTime || ''),
            }))
            .filter((s) => s.startTime && s.endTime && s.startTime !== s.endTime)
        : startTime && endTime && startTime !== endTime
        ? [{ startTime: String(startTime), endTime: String(endTime) }]
        : [];

    if (!boxId || !groundId || !date || targetSegments.length === 0 || !playerName?.trim()) {
      return NextResponse.json({ success: false, message: 'Missing required booking fields' }, { status: 400 });
    }

    const cleanPhone = String(playerPhone || '').replace(/\D/g, '').slice(-10);
    if (cleanPhone.length < 10) {
      return NextResponse.json({ success: false, message: 'Please enter a valid 10-digit mobile number.' }, { status: 400 });
    }

    // Verify box belongs to groundId and caller owns the ground (unless ADMIN)
    const boxRecord = await prisma.box.findUnique({
      where: { id: boxId },
      select: {
        id: true,
        groundId: true,
        isActive: true,
        schedules: true,
        ground: { select: { ownerId: true } },
      },
    });
    if (!boxRecord || boxRecord.groundId !== groundId) {
      return NextResponse.json({ success: false, message: 'Selected box was not found for this ground.' }, { status: 404 });
    }
    if (!boxRecord.isActive) {
      return NextResponse.json({ success: false, message: 'This court/box is currently inactive and cannot be booked.' }, { status: 400 });
    }
    if (payload.role !== 'ADMIN' && boxRecord.ground.ownerId !== payload.userId) {
      return NextResponse.json({ success: false, message: 'Forbidden: you do not own this ground.' }, { status: 403 });
    }

    // Server-side 7-day weekly policy guard (IST / Asia/Kolkata)
    const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const todayIst = `${nowIst.getFullYear()}-${String(nowIst.getMonth() + 1).padStart(2, '0')}-${String(nowIst.getDate()).padStart(2, '0')}`;
    const maxDateIstObj = new Date(nowIst);
    maxDateIstObj.setDate(maxDateIstObj.getDate() + 6);
    const maxDateIst = `${maxDateIstObj.getFullYear()}-${String(maxDateIstObj.getMonth() + 1).padStart(2, '0')}-${String(maxDateIstObj.getDate()).padStart(2, '0')}`;
    if (date < todayIst) {
      return NextResponse.json({ success: false, message: 'Cannot create walk-in booking for a past date.' }, { status: 400 });
    }
    if (date > maxDateIst) {
      return NextResponse.json({ success: false, message: 'Bookings are only allowed within the 7-day weekly window.' }, { status: 400 });
    }
    const dayOfWeek = new Date(`${date}T00:00:00`).getDay();
    const schedulesArr = Array.isArray(boxRecord.schedules) ? (boxRecord.schedules as Array<{ dayOfWeek?: number; openTime?: string }>) : [];
    const daySchedule = schedulesArr.find((s) => s.dayOfWeek === dayOfWeek) || schedulesArr[0];
    const [oh] = String(daySchedule?.openTime || '06:00').split(':').map(Number);
    const openHour = oh || 0;

    if (date === todayIst) {
      const nowMins = nowIst.getHours() * 60 + nowIst.getMinutes();

      for (const seg of targetSegments) {
        const [sh, sm] = String(seg.startTime).split(':').map(Number);
        let slotStartMins = (sh || 0) * 60 + (sm || 0);
        if (openHour > 0 && (sh || 0) < openHour) {
          slotStartMins += 24 * 60;
        }
        if (slotStartMins <= nowMins) {
          return NextResponse.json({ success: false, message: 'This slot time has already passed for today.' }, { status: 400 });
        }
      }
    }

    const toOpenRelativeMins = (t: string) => {
      const [h, m] = String(t).split(':').map(Number);
      let mins = (h || 0) * 60 + (m || 0);
      if (openHour > 0 && (h || 0) < openHour) mins += 24 * 60;
      return mins;
    };
    const sortedSegs = [...targetSegments].sort(
      (a, b) => toOpenRelativeMins(a.startTime) - toOpenRelativeMins(b.startTime)
    );
    for (let i = 0; i < sortedSegs.length - 1; i++) {
      if (timeRangesOverlap(sortedSegs[i].startTime, sortedSegs[i].endTime, sortedSegs[i + 1].startTime, sortedSegs[i + 1].endTime)) {
        return NextResponse.json({ success: false, message: 'Overlapping slot segments in request.' }, { status: 400 });
      }
    }

    const safeTotal = Math.max(0, Math.round(Number(totalAmount) || 0));
    if (safeTotal <= 0) {
      return NextResponse.json({ success: false, message: 'Total amount must be greater than 0.' }, { status: 400 });
    }
    const safeAdvance = Math.min(safeTotal, Math.max(0, Math.round(Number(advanceAmount) || 0)));
    const safeBalance = Math.max(0, safeTotal - safeAdvance);
    const safePaymentMode = paymentMode === 'UPI' ? 'UPI' : 'CASH';

    const id = `BK-OFF-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const paymentStatus =
      safeBalance <= 0
        ? 'FULLY_PAID'
        : safeAdvance > 0
        ? 'ADVANCE_PAID'
        : 'UNPAID';

    const now = new Date();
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

        // 2. Prevent double-booking against existing online/offline bookings
        const existingBookings = await tx.booking.findMany({
          where: {
            boxId,
            date,
            status: { in: ['CONFIRMED', 'COMPLETED', 'HELD'] },
          },
          select: { id: true, status: true, slots: true },
        });

        const dayBlocks = await tx.boxBlock.findMany({
          where: { boxId, date },
        });

        for (const seg of sortedSegs) {
          const overlappingBooking = existingBookings.find((b) =>
            bookingOverlapsRange(
              {
                slots: Array.isArray(b.slots) ? (b.slots as Array<{ startTime: string; endTime: string }>) : [],
              },
              seg.startTime,
              seg.endTime
            )
          );
          if (overlappingBooking) {
            return {
              conflict: true as const,
              reason:
                overlappingBooking.status === 'HELD'
                  ? 'An online player is currently checking out one of these slots. Please wait or pick another slot.'
                  : 'One of the selected slots is already booked! Please refresh your slot grid.',
            };
          }

          // 3. Prevent overlap with existing blocks (midnight-safe)
          const overlappingBlock = dayBlocks.find((blk) =>
            timeRangesOverlap(seg.startTime, seg.endTime, blk.startTime, blk.endTime)
          );
          if (overlappingBlock) {
            return { conflict: true as const, reason: `Slot already blocked: ${overlappingBlock.reason}` };
          }
        }

        const booking = await tx.booking.create({
          data: {
            id,
            boxId,
            groundId,
            playerId: payload.userId,
            date,
            slots: sortedSegs.map((s) => ({ startTime: s.startTime, endTime: s.endTime })),
            totalAmount: safeTotal,
            advanceAmount: safeAdvance,
            balanceAmount: safeBalance,
            paymentStatus,
            status: 'CONFIRMED',
            refundPolicySnapshot: [],
            utr: safeAdvance > 0 ? (safePaymentMode === 'UPI' ? 'UPI-OFFLINE-COLLECT' : 'CASH-AT-TURF') : null,
            advanceVerified: true,
            bookingSource: 'OFFLINE',
            paymentMode: safeAdvance > 0 ? safePaymentMode : null,
            offlinePlayerName: playerName.trim(),
            offlinePlayerPhone: cleanPhone,
            notes: notes || null,
          },
        });

        const createdBlocks = [];
        for (const seg of sortedSegs) {
          const blk = await tx.boxBlock.create({
            data: {
              boxId,
              groundId,
              date,
              startTime: seg.startTime,
              endTime: seg.endTime,
              reason: `Offline Walk-in: ${playerName.trim()} (${cleanPhone})`,
            },
          });
          createdBlocks.push(blk);
        }

        return { conflict: false as const, booking, block: createdBlocks[0], blocks: createdBlocks };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    if (result.conflict) {
      return NextResponse.json({ success: false, message: result.reason }, { status: 409 });
    }

    return NextResponse.json({
      success: true,
      booking: result.booking,
      block: result.block,
      blocks: result.blocks,
    });
  } catch (error: any) {
    if (error?.code === 'P2034') {
      return NextResponse.json(
        { success: false, message: 'Slot was just reserved by another player! Please refresh.' },
        { status: 409 }
      );
    }
    console.error('Error in POST /api/bookings/offline:', error);
    return NextResponse.json({ success: false, message: 'Failed to create offline booking' }, { status: 500 });
  }
}
