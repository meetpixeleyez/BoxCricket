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
    const body = await req.json();
    const { status, rejectMessage } = body as { status: 'ACCEPTED' | 'REJECTED'; rejectMessage?: string };

    const existing = await prisma.joinRequest.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });

    const updated = await prisma.joinRequest.update({
      where: { id },
      data: { status, rejectMessage: rejectMessage || null },
    });

    if (status === 'ACCEPTED' && existing.postType === 'TEAM_POST') {
      const tp = await prisma.teamPost.findUnique({ where: { id: existing.targetPostId } });
      if (tp) {
        const updatedNeeded = Math.max(0, tp.neededPlayers - 1);
        await prisma.teamPost.update({
          where: { id: tp.id },
          data: {
            neededPlayers: updatedNeeded,
            status: updatedNeeded === 0 ? 'FILLED' : 'OPEN',
          },
        });
      }
    } else if (status === 'ACCEPTED' && existing.postType === 'AVAILABILITY') {
      await prisma.availabilityPost
        .update({
          where: { id: existing.targetPostId },
          data: { status: 'MATCHED' },
        })
        .catch(() => null);
    }

    return NextResponse.json({ success: true, request: updated });
  } catch (error) {
    console.error('Error in PATCH /api/join-requests/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to update join request' }, { status: 500 });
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
    await prisma.joinRequest.delete({ where: { id } }).catch(() => null);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/join-requests/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to delete join request' }, { status: 500 });
  }
}
