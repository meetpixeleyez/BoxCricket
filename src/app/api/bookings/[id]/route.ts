import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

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
    const { action, reason, received } = body as {
      action: 'CANCEL' | 'VERIFY_ADVANCE' | 'MARK_COMPLETED' | 'MARK_BALANCE_PAID';
      reason?: string;
      received?: boolean;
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
      const matchDateTime = new Date(`${existing.date}T${existing.startTime}:00`);
      const diffHours = (matchDateTime.getTime() - Date.now()) / (1000 * 60 * 60);
      const tiers = Array.isArray(existing.refundPolicySnapshot)
        ? [...(existing.refundPolicySnapshot as { hoursBefore: number; refundPercent: number }[])]
        : [];
      tiers.sort((a, b) => b.hoursBefore - a.hoursBefore);

      let refundPercent = 0;
      for (const tier of tiers) {
        if (diffHours >= tier.hoursBefore) {
          refundPercent = tier.refundPercent;
          break;
        }
      }
      const refundAmount = Math.round((existing.advanceAmount * refundPercent) / 100);

      const updated = await prisma.booking.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          paymentStatus: refundAmount > 0 ? 'REFUND_DUE' : existing.paymentStatus,
          cancellationReason: reason || 'Cancelled',
          refundAmount,
        },
      });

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
      const updated = await prisma.booking.update({
        where: { id },
        data: received
          ? { advanceVerified: true, paymentStatus: 'ADVANCE_PAID' }
          : {
              status: 'CANCELLED',
              cancellationReason: 'Owner flagged advance payment as NOT received in bank',
            },
      });
      return NextResponse.json({ success: true, booking: updated });
    }

    if (action === 'MARK_COMPLETED') {
      const updated = await prisma.booking.update({
        where: { id },
        data: { status: 'COMPLETED', paymentStatus: 'FULLY_PAID', balanceAmount: 0 },
      });
      return NextResponse.json({ success: true, booking: updated });
    }

    if (action === 'MARK_BALANCE_PAID') {
      const updated = await prisma.booking.update({
        where: { id },
        data: { balanceAmount: 0, paymentStatus: 'FULLY_PAID' },
      });
      return NextResponse.json({ success: true, booking: updated });
    }

    return NextResponse.json({ success: false, message: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('Error in PATCH /api/bookings/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to update booking' }, { status: 500 });
  }
}
