import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const requests = await prisma.joinRequest.findMany({ orderBy: { createdAt: 'desc' } });
    return NextResponse.json({
      success: true,
      requests: requests.map((r) => ({
        ...r,
        message: r.message || undefined,
        rejectMessage: r.rejectMessage || undefined,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/join-requests:', error);
    return NextResponse.json({ success: false, message: 'Failed to load join requests' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });

    const body = await req.json();
    const existing = await prisma.joinRequest.findFirst({
      where: {
        senderId: payload.userId,
        targetPostId: body.targetPostId,
        status: { not: 'REJECTED' },
      },
    });
    if (existing) {
      return NextResponse.json({
        success: true,
        request: { ...existing, createdAt: existing.createdAt.toISOString() },
      });
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    const created = await prisma.joinRequest.create({
      data: {
        senderId: payload.userId,
        senderName: user?.name || 'Player',
        senderPhone: user?.phone || '',
        senderRole: user?.playingRole || 'ALL_ROUNDER',
        senderSkill: user?.skillLevel || 'INTERMEDIATE',
        receiverId: body.receiverId,
        targetPostId: body.targetPostId,
        postType: body.postType,
        message: body.message || null,
        status: 'PENDING',
      },
    });

    return NextResponse.json({
      success: true,
      request: { ...created, createdAt: created.createdAt.toISOString() },
    });
  } catch (error) {
    console.error('Error in POST /api/join-requests:', error);
    return NextResponse.json({ success: false, message: 'Failed to send request' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });

    await prisma.joinRequest.deleteMany({
      where: {
        receiverId: payload.userId,
        status: { not: 'PENDING' },
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/join-requests:', error);
    return NextResponse.json({ success: false, message: 'Failed to clear requests' }, { status: 500 });
  }
}
