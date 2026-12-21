import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.availabilityPost.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
    if (existing.playerId !== payload.userId && payload.role !== 'ADMIN') {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const data: Record<string, any> = {};
    for (const key of ['role', 'skill', 'date', 'timeWindow', 'centerArea', 'lat', 'lng', 'radiusKm', 'note', 'status']) {
      if (body[key] !== undefined) data[key] = body[key];
    }

    const updated = await prisma.availabilityPost.update({ where: { id }, data });
    if (body.status === 'EXPIRED') {
      await prisma.joinRequest.deleteMany({ where: { targetPostId: id } });
    }

    return NextResponse.json({ success: true, post: updated });
  } catch (error) {
    console.error('Error in PATCH /api/availability-posts/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to update post' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.availabilityPost.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: true });
    if (existing.playerId !== payload.userId && payload.role !== 'ADMIN') {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    await prisma.availabilityPost.delete({ where: { id } });
    await prisma.joinRequest.deleteMany({ where: { targetPostId: id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/availability-posts/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to delete post' }, { status: 500 });
  }
}
