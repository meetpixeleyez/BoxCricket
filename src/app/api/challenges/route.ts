import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const challenges = await prisma.challenge.findMany({ orderBy: { createdAt: 'desc' } });
    return NextResponse.json({
      success: true,
      challenges: challenges.map((c) => ({
        ...c,
        groundName: c.groundName || undefined,
        counterDate: c.counterDate || undefined,
        counterTime: c.counterTime || undefined,
        matchResult: c.matchResult || undefined,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/challenges:', error);
    return NextResponse.json({ success: false, message: 'Failed to load challenges' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    const body = await req.json();

    const created = await prisma.challenge.create({
      data: {
        fromTeamId: body.fromTeamId,
        fromTeamName: body.fromTeamName,
        fromCaptainName: user?.name || 'Captain',
        fromCaptainPhone: user?.phone || '',
        toTeamId: body.toTeamId,
        toTeamName: body.toTeamName,
        toCaptainName: body.toCaptainName,
        toCaptainPhone: body.toCaptainPhone,
        date: body.date,
        time: body.time,
        overs: Number(body.overs) || 8,
        groundName: body.groundName || null,
        status: 'PENDING',
      },
    });

    return NextResponse.json({
      success: true,
      challenge: {
        ...created,
        groundName: created.groundName || undefined,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in POST /api/challenges:', error);
    return NextResponse.json({ success: false, message: 'Failed to create challenge' }, { status: 500 });
  }
}
