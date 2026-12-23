import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { bookingOverlapsRange, timeRangesOverlap } from '@/lib/dateUtils';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    const authPayload = token ? await verifyAuthToken(token).catch(() => null) : null;

    const blocks = await prisma.boxBlock.findMany({
      include: { ground: { select: { ownerId: true } } },
    });

    const sanitizedBlocks = blocks.map(({ ground, ...blk }) => {
      const canViewPii = Boolean(
        authPayload?.userId &&
          (authPayload.role === 'ADMIN' || ground?.ownerId === authPayload.userId)
      );
      const isWalkInReason = (blk.reason || '').startsWith('Offline Walk-in:');
      return {
        ...blk,
        reason: isWalkInReason && !canViewPii ? 'Reserved' : blk.reason,
      };
    });

    return NextResponse.json({ success: true, blocks: sanitizedBlocks });
  } catch (error) {
    console.error('Error in GET /api/blocks:', error);
    return NextResponse.json({ success: false, message: 'Failed to load blocks' }, { status: 500 });
  }
}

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

    const { boxId, groundId, date, startTime, endTime, segments, reason } = await req.json();
    const targetSegments: Array<{ startTime: string; endTime: string }> =
      Array.isArray(segments) && segments.length > 0
        ? segments
            .map((s: any) => ({ startTime: String(s.startTime || ''), endTime: String(s.endTime || '') }))
            .filter((s) => s.startTime && s.endTime && s.startTime !== s.endTime)
        : startTime && endTime && startTime !== endTime
        ? [{ startTime: String(startTime), endTime: String(endTime) }]
        : [];

    if (!boxId || !groundId || !date || targetSegments.length === 0) {
      return NextResponse.json({ success: false, message: 'Missing required fields' }, { status: 400 });
    }

    const boxRecord = await prisma.box.findUnique({
      where: { id: boxId },
      select: { id: true, groundId: true, isActive: true, ground: { select: { ownerId: true } } },
    });
    if (!boxRecord || boxRecord.groundId !== groundId) {
      return NextResponse.json({ success: false, message: 'Selected box was not found for this ground.' }, { status: 404 });
    }
    if (!boxRecord.isActive) {
      return NextResponse.json({ success: false, message: 'This court/box is currently inactive.' }, { status: 400 });
    }
    if (payload.role !== 'ADMIN' && boxRecord.ground.ownerId !== payload.userId) {
      return NextResponse.json({ success: false, message: 'Forbidden: you do not own this ground.' }, { status: 403 });
    }

    const now = new Date();
    const result = await prisma.$transaction(
      async (tx) => {
        await tx.booking.deleteMany({
          where: {
            boxId,
            date,
            status: 'HELD',
            holdExpiresAt: { lte: now },
          },
        });

        const existingBookings = await tx.booking.findMany({
          where: {
            boxId,
            date,
            status: { in: ['CONFIRMED', 'COMPLETED', 'HELD'] },
          },
          select: { id: true, status: true, slots: true },
        });

        const dayBlocks = await tx.boxBlock.findMany({ where: { boxId, date } });

        for (const seg of targetSegments) {
          const overlappingBooking = existingBookings.find((b) =>
            bookingOverlapsRange(
              { slots: Array.isArray(b.slots) ? (b.slots as Array<{ startTime: string; endTime: string }>) : [] },
              seg.startTime,
              seg.endTime
            )
          );
          if (overlappingBooking) {
            return {
              conflict: true as const,
              reason:
                overlappingBooking.status === 'HELD'
                  ? 'An online player is currently checking out this slot. Please wait or pick another slot.'
                  : 'Cannot lock slot: an active booking already exists for this time.',
            };
          }

          const overlappingBlock = dayBlocks.find((blk) =>
            timeRangesOverlap(seg.startTime, seg.endTime, blk.startTime, blk.endTime)
          );
          if (overlappingBlock) {
            return { conflict: true as const, reason: `Slot already blocked: ${overlappingBlock.reason}` };
          }
        }

        const createdBlocks = [];
        for (const seg of targetSegments) {
          const blk = await tx.boxBlock.create({
            data: {
              boxId,
              groundId,
              date,
              startTime: seg.startTime,
              endTime: seg.endTime,
              reason: reason || 'Maintenance',
            },
          });
          createdBlocks.push(blk);
        }

        return { conflict: false as const, block: createdBlocks[0], blocks: createdBlocks };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    if (result.conflict) {
      return NextResponse.json({ success: false, message: result.reason }, { status: 409 });
    }

    return NextResponse.json({ success: true, block: result.block, blocks: result.blocks });
  } catch (error: any) {
    if (error?.code === 'P2034') {
      return NextResponse.json(
        { success: false, message: 'Slot state changed concurrently. Please refresh and try again.' },
        { status: 409 }
      );
    }
    console.error('Error in POST /api/blocks:', error);
    return NextResponse.json({ success: false, message: 'Failed to create block' }, { status: 500 });
  }
}
