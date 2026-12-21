import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }
    const payload = await verifyAuthToken(token);
    if (!payload?.userId || (payload.role !== 'OWNER' && payload.role !== 'ADMIN')) {
      return NextResponse.json({ success: false, message: 'Owner access required' }, { status: 403 });
    }

    const { id } = await params;
    await prisma.boxBlock.delete({ where: { id } }).catch(() => null);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/blocks/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to delete block' }, { status: 500 });
  }
}
