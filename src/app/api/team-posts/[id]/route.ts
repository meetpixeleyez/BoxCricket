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
    const existing = await prisma.teamPost.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
    if (existing.captainId !== payload.userId && payload.role !== 'ADMIN') {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const data: Record<string, any> = {};
    for (const key of ['teamName', 'groundName', 'area', 'lat', 'lng', 'neededPlayers', 'date', 'time', 'note', 'status']) {
      if (body[key] !== undefined) data[key] = body[key];
    }

    if (data.neededPlayers !== undefined) {
      if (data.neededPlayers <= 0 && (data.status || existing.status) === 'OPEN') {
        data.status = 'FILLED';
      } else if (data.neededPlayers > 0 && existing.status === 'FILLED' && body.status === undefined) {
        data.status = 'OPEN';
      }
    }

    const updated = await prisma.teamPost.update({ where: { id }, data });
    if (body.status === 'CLOSED') {
      await prisma.joinRequest.deleteMany({ where: { targetPostId: id } });
    }

    return NextResponse.json({ success: true, post: updated });
  } catch (error) {
    console.error('Error in PATCH /api/team-posts/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to update team post' }, { status: 500 });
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
    const existing = await prisma.teamPost.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: true });
    if (existing.captainId !== payload.userId && payload.role !== 'ADMIN') {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    await prisma.teamPost.delete({ where: { id } });
    await prisma.joinRequest.deleteMany({ where: { targetPostId: id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/team-posts/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to delete team post' }, { status: 500 });
  }
}
