import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const reviews = await prisma.review.findMany({
      include: { player: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      reviews: reviews.map((r) => ({
        id: r.id,
        bookingId: r.bookingId,
        groundId: r.groundId,
        playerId: r.playerId,
        playerName: r.player?.name || 'Player',
        rating: r.rating,
        comment: r.comment,
        photos: Array.isArray(r.photos) ? r.photos : [],
        ownerReply: r.ownerReply || undefined,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/reviews:', error);
    return NextResponse.json({ success: false, message: 'Failed to load reviews' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });

    const body = await req.json();
    const { bookingId, groundId, rating, comment, photos = [] } = body;

    if (!bookingId || !groundId || !rating) {
      return NextResponse.json({ success: false, message: 'Missing review details' }, { status: 400 });
    }

    const created = await prisma.review.create({
      data: {
        bookingId,
        groundId,
        playerId: payload.userId,
        rating: Number(rating),
        comment: comment || '',
        photos: Array.isArray(photos) ? photos : [],
      },
      include: { player: { select: { name: true } } },
    });

    // Recalculate ground average rating and total reviews from DB
    const stats = await prisma.review.aggregate({
      where: { groundId },
      _avg: { rating: true },
      _count: { rating: true },
    });

    const avgRating = Number((stats._avg.rating || Number(rating)).toFixed(1));
    const totalReviews = stats._count.rating || 1;

    await prisma.ground.update({
      where: { id: groundId },
      data: { avgRating, totalReviews },
    });

    return NextResponse.json({
      success: true,
      review: {
        id: created.id,
        bookingId: created.bookingId,
        groundId: created.groundId,
        playerId: created.playerId,
        playerName: created.player?.name || 'Player',
        rating: created.rating,
        comment: created.comment,
        photos: Array.isArray(created.photos) ? created.photos : [],
        ownerReply: created.ownerReply || undefined,
        createdAt: created.createdAt.toISOString(),
      },
      groundStats: { avgRating, totalReviews },
    });
  } catch (error) {
    console.error('Error in POST /api/reviews:', error);
    return NextResponse.json({ success: false, message: 'Failed to submit review' }, { status: 500 });
  }
}
