import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getBookingStartTime } from '@/lib/dateUtils';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) {
      return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const { action, reason, received, paymentMode, collectBalance, fullRefund } = body as {
      action: 'CANCEL' | 'VERIFY_ADVANCE' | 'MARK_COMPLETED' | 'MARK_BALANCE_PAID' | 'MARK_REFUNDED' | 'MARK_NO_SHOW';
      reason?: string;
      received?: boolean;
      paymentMode?: 'CASH' | 'UPI';
      collectBalance?: boolean;
      fullRefund?: boolean;
    };

    const existing = await prisma.booking.findUnique({
      where: { id },
      include: { ground: { select: { ownerId: true } } },
    });

    if (!existing) {
      return NextResponse.json({ success: false, message: 'Booking not found' }, { status: 404 });
    }

    const isOwnerOrAdmin =
      payload.role === 'ADMIN' || existing.ground.ownerId === payload.userId;
    const isPlayer = existing.playerId === payload.userId;

    if (!isOwnerOrAdmin && !isPlayer) {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    if (action === 'CANCEL') {
      if (existing.status !== 'CONFIRMED' && existing.status !== 'HELD') {
        return NextResponse.json(
          { success: false, message: `Cannot cancel a booking that is already ${existing.status.toLowerCase()}.` },
          { status: 409 }
        );
      }
      const normalizedReason = (reason || '').trim();
      const isNoShowReason = isOwnerOrAdmin && normalizedReason.toLowerCase().includes('did not show up');
      if (isNoShowReason) {
        const updated = await prisma.booking.update({
          where: { id },
          data: {
            status: 'NO_SHOW',
            cancellationReason: normalizedReason || 'Customer did not show up',
            refundAmount: 0,
          },
        });
        if (existing.bookingSource === 'OFFLINE') {
          const slotsArr = Array.isArray((existing as any).slots) ? (existing as any).slots : [];
          for (const seg of slotsArr) {
            if (seg?.startTime && seg?.endTime) {
              await prisma.boxBlock.deleteMany({
                where: {
                  boxId: existing.boxId,
                  date: existing.date,
                  startTime: seg.startTime,
                  endTime: seg.endTime,
                  reason: { startsWith: 'Offline Walk-in:' },
                },
              });
            }
          }
        }
        return NextResponse.json({
          success: true,
          booking: updated,
          refundAmount: 0,
          refundPercent: 0,
        });
      }

      const isOwnerFaultCancel =
        isOwnerOrAdmin &&
        (fullRefund === true ||
          normalizedReason.toLowerCase().includes('maintenance') ||
          normalizedReason.toLowerCase().includes('weather') ||
          normalizedReason.toLowerCase().includes('double booking'));

      let refundPercent = 0;
      if (isOwnerFaultCancel) {
        refundPercent = 100;
      } else {
        const startTimeStr = getBookingStartTime({
          slots: Array.isArray((existing as any).slots) ? (existing as any).slots : [],
        });
        const matchDateTime = new Date(`${existing.date}T${startTimeStr || '00:00'}:00`);
        const diffHours = (matchDateTime.getTime() - Date.now()) / (1000 * 60 * 60);
        const tiers = Array.isArray(existing.refundPolicySnapshot)
          ? [...(existing.refundPolicySnapshot as { hoursBefore: number; refundPercent: number }[])]
          : [];
        tiers.sort((a, b) => b.hoursBefore - a.hoursBefore);

        for (const tier of tiers) {
          if (diffHours >= tier.hoursBefore) {
            refundPercent = tier.refundPercent;
            break;
          }
        }
      }
      const refundAmount = Math.round((existing.advanceAmount * refundPercent) / 100);

      const updated = await prisma.booking.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          paymentStatus: refundAmount > 0 ? 'REFUND_DUE' : existing.paymentStatus,
          cancellationReason: normalizedReason || 'Cancelled',
          refundAmount,
        },
      });

      if (existing.bookingSource === 'OFFLINE') {
        const slotsArr = Array.isArray((existing as any).slots) ? (existing as any).slots : [];
        for (const seg of slotsArr) {
          if (seg?.startTime && seg?.endTime) {
            await prisma.boxBlock.deleteMany({
              where: {
                boxId: existing.boxId,
                date: existing.date,
                startTime: seg.startTime,
                endTime: seg.endTime,
                reason: { startsWith: 'Offline Walk-in:' },
              },
            });
          }
        }
      }

      return NextResponse.json({
        success: true,
        booking: updated,
        refundAmount,
        refundPercent,
      });
    }

    if (!isOwnerOrAdmin) {
      return NextResponse.json({ success: false, message: 'Owner access required' }, { status: 403 });
    }

    if (action === 'VERIFY_ADVANCE') {
      if (existing.status !== 'CONFIRMED') {
        return NextResponse.json(
          { success: false, message: `Cannot verify advance for ${existing.status.toLowerCase()} booking.` },
          { status: 409 }
        );
      }
      const updated = await prisma.booking.update({
        where: { id },
        data: received
          ? {
              advanceVerified: true,
              paymentStatus: existing.balanceAmount <= 0 ? 'FULLY_PAID' : 'ADVANCE_PAID',
            }
          : {
              status: 'CANCELLED',
              advanceVerified: false,
              refundAmount: 0,
              cancellationReason: 'Owner flagged advance payment as NOT received in bank',
            },
      });
      return NextResponse.json({ success: true, booking: updated });
    }

    if (action === 'MARK_COMPLETED') {
      if (existing.status !== 'CONFIRMED') {
        return NextResponse.json(
          { success: false, message: `Cannot complete a booking that is ${existing.status.toLowerCase()}.` },
          { status: 409 }
        );
      }
      if (existing.balanceAmount > 0 && !collectBalance) {
        return NextResponse.json(
          { success: false, message: `Balance of ₹${existing.balanceAmount} is still due. Collect balance before completing.` },
          { status: 400 }
        );
      }
      const updated = await prisma.booking.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          paymentStatus: 'FULLY_PAID',
          balanceAmount: 0,
          advanceVerified: existing.advanceAmount > 0 ? true : existing.advanceVerified,
          ...(existing.balanceAmount > 0 && paymentMode ? { paymentMode } : {}),
        },
      });
      return NextResponse.json({ success: true, booking: updated });
    }

    if (action === 'MARK_BALANCE_PAID') {
      if (existing.status !== 'CONFIRMED') {
        return NextResponse.json(
          { success: false, message: `Cannot collect balance for ${existing.status.toLowerCase()} booking.` },
          { status: 409 }
        );
      }
      const updated = await prisma.booking.update({
        where: { id },
        data: {
          balanceAmount: 0,
          paymentStatus: 'FULLY_PAID',
          advanceVerified: existing.advanceAmount > 0 ? true : existing.advanceVerified,
          ...(paymentMode ? { paymentMode } : {}),
        },
      });
      return NextResponse.json({ success: true, booking: updated });
    }

    if (action === 'MARK_REFUNDED') {
      if (existing.paymentStatus !== 'REFUND_DUE') {
        return NextResponse.json({ success: false, message: 'No refund due for this booking' }, { status: 400 });
      }
      const updated = await prisma.booking.update({
        where: { id },
        data: { paymentStatus: 'REFUNDED' },
      });
      return NextResponse.json({ success: true, booking: updated });
    }

    if (action === 'MARK_NO_SHOW') {
      if (existing.status !== 'CONFIRMED') {
        return NextResponse.json(
          { success: false, message: `Cannot mark no-show for ${existing.status.toLowerCase()} booking.` },
          { status: 409 }
        );
      }
      const updated = await prisma.booking.update({
        where: { id },
        data: {
          status: 'NO_SHOW',
          refundAmount: 0,
          cancellationReason: reason || 'Customer did not show up',
        },
      });
      if (existing.bookingSource === 'OFFLINE') {
        const slotsArr = Array.isArray((existing as any).slots) ? (existing as any).slots : [];
        for (const seg of slotsArr) {
          if (seg?.startTime && seg?.endTime) {
            await prisma.boxBlock.deleteMany({
              where: {
                boxId: existing.boxId,
                date: existing.date,
                startTime: seg.startTime,
                endTime: seg.endTime,
                reason: { startsWith: 'Offline Walk-in:' },
              },
            });
          }
        }
      }
      return NextResponse.json({ success: true, booking: updated });
    }

    return NextResponse.json({ success: false, message: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('Error in PATCH /api/bookings/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to update booking' }, { status: 500 });
  }
}
