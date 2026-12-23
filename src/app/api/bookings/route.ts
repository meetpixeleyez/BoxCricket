import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const boxId = searchParams.get('boxId');
    const date = searchParams.get('date');

    const token = req.cookies.get(COOKIE_NAME)?.value;
    const authPayload = token ? await verifyAuthToken(token).catch(() => null) : null;

    const now = new Date();

    // Clean up any expired HELD bookings so slots become available immediately
    await prisma.booking.deleteMany({
      where: {
        status: 'HELD',
        holdExpiresAt: { lte: now },
      },
    });

    const whereClause: any =
      boxId || date
        ? { status: { in: ['CONFIRMED', 'COMPLETED', 'HELD'] } }
        : { status: { in: ['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'HELD'] } };
    if (boxId) whereClause.boxId = boxId;
    if (date) whereClause.date = date;

    const bookings = await prisma.booking.findMany({
      where: whereClause,
      include: {
        player: { select: { name: true, phone: true } },
        box: { select: { name: true } },
        ground: { select: { name: true, area: true, phone: true, addressLine: true, ownerId: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      bookings: bookings.map((b) => {
        const authPhoneDigits = (authPayload?.phone || '').replace(/\D/g, '').slice(-10);
        const offlinePhoneDigits = (b.offlinePlayerPhone || '').replace(/\D/g, '').slice(-10);
        const isOfflineBookingForUser = Boolean(
          b.bookingSource === 'OFFLINE' &&
            authPhoneDigits &&
            offlinePhoneDigits &&
            authPhoneDigits === offlinePhoneDigits
        );
        const canViewPii = Boolean(
          authPayload?.userId &&
            (authPayload.role === 'ADMIN' ||
              b.playerId === authPayload.userId ||
              b.ground?.ownerId === authPayload.userId ||
              isOfflineBookingForUser)
        );
        return {
          id: b.id,
          boxId: b.boxId,
          boxName: b.box?.name || 'Box',
          groundId: b.groundId,
          groundName: b.ground?.name || 'Ground',
          groundArea: b.ground?.area || 'Surat',
          groundPhone: b.ground?.phone || '',
          groundAddress: b.ground?.addressLine || '',
          playerId: b.playerId,
          playerName:
            b.status === 'HELD'
              ? 'Reserved (In Checkout)'
              : !canViewPii
              ? 'Booked'
              : b.bookingSource === 'OFFLINE' && b.offlinePlayerName
              ? b.offlinePlayerName
              : b.player?.name || 'Player',
          playerPhone: !canViewPii
            ? ''
            : b.bookingSource === 'OFFLINE' && b.offlinePlayerPhone
            ? b.offlinePlayerPhone
            : b.player?.phone || '',
          date: b.date,
          slots: Array.isArray((b as any).slots) ? (b as any).slots : [],
          totalAmount: b.totalAmount,
          advanceAmount: b.advanceAmount,
          balanceAmount: b.balanceAmount,
          paymentStatus: b.paymentStatus,
          status: b.status,
          utr: canViewPii ? b.utr || undefined : undefined,
          advanceVerified: b.advanceVerified,
          refundPolicySnapshot: Array.isArray(b.refundPolicySnapshot) ? b.refundPolicySnapshot : [],
          cancellationReason: b.cancellationReason || undefined,
          refundAmount: b.refundAmount ?? undefined,
          bookingSource: b.bookingSource || 'ONLINE',
          paymentMode: b.paymentMode || undefined,
          notes: canViewPii ? b.notes || undefined : undefined,
          holdExpiresAt: b.holdExpiresAt?.toISOString() || null,
          createdAt: b.createdAt.toISOString(),
        };
      }),
    });
  } catch (error) {
    console.error('Error fetching bookings in GET /api/bookings:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to load bookings' },
      { status: 500 }
    );
  }
}
