import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const blocks = await prisma.boxBlock.findMany();
    return NextResponse.json({ success: true, blocks });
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

    const { boxId, groundId, date, startTime, endTime, reason } = await req.json();
    if (!boxId || !groundId || !date || !startTime || !endTime) {
      return NextResponse.json({ success: false, message: 'Missing required fields' }, { status: 400 });
    }

    const block = await prisma.boxBlock.create({
      data: {
        boxId,
        groundId,
        date,
        startTime,
        endTime,
        reason: reason || 'Maintenance',
      },
    });

    return NextResponse.json({ success: true, block });
  } catch (error) {
    console.error('Error in POST /api/blocks:', error);
    return NextResponse.json({ success: false, message: 'Failed to create block' }, { status: 500 });
  }
}
