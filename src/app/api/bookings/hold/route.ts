import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { bookingOverlapsRange, timeRangesOverlap } from '@/lib/dateUtils';
import { getSlotPriceForBox } from '@/lib/slotPricing';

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
      segments,
      refundPolicySnapshot = [],
    } = body;

    const targetSegments: Array<{
      startTime: string;
      endTime: string;
      totalAmount: number;
      advanceAmount: number;
      balanceAmount: number;
    }> =
      Array.isArray(segments) && segments.length > 0
        ? segments.map((seg: any) => ({
            startTime: String(seg.startTime || ''),
            endTime: String(seg.endTime || ''),
            totalAmount: Number(seg.totalAmount) || 0,
            advanceAmount: Number(seg.advanceAmount) || 0,
            balanceAmount: Number(seg.balanceAmount) || 0,
          }))
        : [
            {
              startTime: String(startTime || ''),
              endTime: String(endTime || ''),
              totalAmount: Number(totalAmount) || 0,
              advanceAmount: Number(advanceAmount) || 0,
              balanceAmount: Number(balanceAmount) || 0,
            },
          ];

    if (
      !boxId ||
      !groundId ||
      !date ||
      targetSegments.some((s) => !s.startTime || !s.endTime)
    ) {
      return NextResponse.json(
        { success: false, message: 'Missing slot details.' },
        { status: 400 }
      );
    }

    // Server-side 7-day weekly policy guard (IST / Asia/Kolkata)
    const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const todayIst = `${nowIst.getFullYear()}-${String(nowIst.getMonth() + 1).padStart(2, '0')}-${String(nowIst.getDate()).padStart(2, '0')}`;
    const maxDateIstObj = new Date(nowIst);
    maxDateIstObj.setDate(maxDateIstObj.getDate() + 6);
    const maxDateIst = `${maxDateIstObj.getFullYear()}-${String(maxDateIstObj.getMonth() + 1).padStart(2, '0')}-${String(maxDateIstObj.getDate()).padStart(2, '0')}`;
    if (date < todayIst) {
      return NextResponse.json(
        { success: false, message: 'Cannot book a slot for a past date.' },
        { status: 400 }
      );
    }
    if (date > maxDateIst) {
      return NextResponse.json(
        { success: false, message: 'Bookings are only allowed within the 7-day weekly window.' },
        { status: 400 }
      );
    }
    // Ensure referenced box and live ground exist in DB, and load pricing + owner payment settings
    const boxRecord = await prisma.box.findUnique({
      where: { id: boxId },
      select: {
        id: true,
        groundId: true,
        basePrice: true,
        slotMinutes: true,
        schedules: true,
        ground: {
          select: {
            owner: {
              select: {
                paymentSettings: true,
              },
            },
          },
        },
      },
    });
    if (!boxRecord || boxRecord.groundId !== groundId) {
      return NextResponse.json(
        { success: false, message: 'Selected box was not found. Please refresh the page and try again.' },
        { status: 404 }
      );
    }

    if (date === todayIst) {
      const nowMins = nowIst.getHours() * 60 + nowIst.getMinutes();
      const dayOfWeek = new Date(`${date}T00:00:00`).getDay();
      const schedulesArr = Array.isArray(boxRecord.schedules) ? (boxRecord.schedules as Array<{ dayOfWeek?: number; openTime?: string }>) : [];
      const daySchedule = schedulesArr.find((s) => s.dayOfWeek === dayOfWeek) || schedulesArr[0];
      const [oh] = String(daySchedule?.openTime || '06:00').split(':').map(Number);
      const openHour = oh || 0;

      for (const seg of targetSegments) {
        const [sh, sm] = String(seg.startTime).split(':').map(Number);
        let slotStartMins = (sh || 0) * 60 + (sm || 0);
        if (openHour > 0 && (sh || 0) < openHour) {
          slotStartMins += 24 * 60;
        }
        if (slotStartMins <= nowMins) {
          return NextResponse.json(
            { success: false, message: 'This slot time has already passed for today.' },
            { status: 400 }
          );
        }
      }
    }

    const now = new Date();
    const holdExpiresAt = new Date(now.getTime() + 5 * 60 * 1000); // 5-minute checkout hold

    // Compute authoritative server-side price, advance & refund policy
    const dayOfWeek = new Date(`${date}T00:00:00`).getDay();
    const intervalMinutes = boxRecord.slotMinutes || 60;
    const boxForPricing = {
      basePrice: boxRecord.basePrice,
      schedules: Array.isArray(boxRecord.schedules) ? (boxRecord.schedules as any[]) : [],
    } as any;

    let serverTotalAmount = 0;
    for (const seg of targetSegments) {
      const [sh, sm] = seg.startTime.split(':').map(Number);
      const [eh, em] = seg.endTime.split(':').map(Number);
      const startMin = (sh || 0) * 60 + (sm || 0);
      let endMin = (eh || 0) * 60 + (em || 0);
      if (endMin <= startMin) endMin += 24 * 60;

      let cur = startMin;
      while (cur + intervalMinutes <= endMin) {
        const hh = String(Math.floor(cur / 60) % 24).padStart(2, '0');
        const mm = String(cur % 60).padStart(2, '0');
        const { price } = getSlotPriceForBox(boxForPricing, dayOfWeek, `${hh}:${mm}`);
        serverTotalAmount += price || boxRecord.basePrice || 0;
        cur += intervalMinutes;
      }
    }

    const ps = boxRecord.ground?.owner?.paymentSettings;
    const advEnabled = ps?.advanceEnabled ?? true;
    const advType = ps?.advanceType || 'PERCENT';
    const advVal = advEnabled ? (ps?.advanceValue ?? 30) : 0;
    const minAdvance =
      !advEnabled || advVal <= 0
        ? 0
        : advType === 'FIXED'
        ? Math.min(serverTotalAmount, advVal)
        : Math.round((serverTotalAmount * advVal) / 100);

    const requestedAdv = Number(advanceAmount) || 0;
    const isFullPayment = serverTotalAmount > 0 && requestedAdv >= serverTotalAmount;
    const serverAdvanceAmount = isFullPayment ? serverTotalAmount : minAdvance;
    const serverBalanceAmount = Math.max(0, serverTotalAmount - serverAdvanceAmount);
    const serverRefundPolicy = Array.isArray(ps?.refundTiers) ? ps.refundTiers : [];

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

        // 2. Check overlapping CONFIRMED / COMPLETED / active HELD bookings (supports multi-segment slots)
        const existingBookings = await tx.booking.findMany({
          where: {
            boxId,
            date,
            status: { in: ['CONFIRMED', 'COMPLETED', 'HELD'] },
          },
          select: {
            id: true,
            status: true,
            slots: true,
          },
        });

        for (const seg of targetSegments) {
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
                  ? 'Another player is currently checking out this slot. Please try another slot or wait a few minutes.'
                  : 'This slot was just booked by another player!',
            };
          }

          // 3. Check overlapping offline/maintenance blocks (midnight-safe)
          const dayBlocks = await tx.boxBlock.findMany({
            where: { boxId, date },
          });
          const overlappingBlock = dayBlocks.find((blk) =>
            timeRangesOverlap(seg.startTime, seg.endTime, blk.startTime, blk.endTime)
          );

          if (overlappingBlock) {
            return { conflict: true as const, reason: `Slot blocked: ${overlappingBlock.reason}` };
          }
        }

        // 4. Create 1 single 5-minute HELD booking covering all selected slot segments
        const sortedSegs = [...targetSegments].sort((a, b) => a.startTime.localeCompare(b.startTime));

        const holdId = `BK-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
        const held = await tx.booking.create({
          data: {
            id: holdId,
            boxId,
            groundId,
            playerId: payload.userId,
            date,
            slots: sortedSegs.map((s) => ({ startTime: s.startTime, endTime: s.endTime })),
            totalAmount: serverTotalAmount,
            advanceAmount: serverAdvanceAmount,
            balanceAmount: serverBalanceAmount,
            paymentStatus: 'UNPAID',
            status: 'HELD',
            holdExpiresAt,
            refundPolicySnapshot: serverRefundPolicy as any,
          } as any,
        });

        return { conflict: false as const, bookings: [held] };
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
      holdId: result.bookings[0].id,
      holdIds: result.bookings.map((b) => b.id),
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
