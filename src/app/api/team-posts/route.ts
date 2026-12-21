import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const posts = await prisma.teamPost.findMany({ orderBy: { createdAt: 'desc' } });
    return NextResponse.json({
      success: true,
      posts: posts.map((p) => ({
        ...p,
        note: p.note || undefined,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/team-posts:', error);
    return NextResponse.json({ success: false, message: 'Failed to load team posts' }, { status: 500 });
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

    const created = await prisma.teamPost.create({
      data: {
        teamId: body.teamId || `team_${Date.now()}`,
        teamName: body.teamName,
        captainId: payload.userId,
        captainName: user?.name || 'Captain',
        captainPhone: body.captainPhone?.trim() || user?.phone || '',
        groundName: body.groundName,
        area: body.area,
        lat: Number(body.lat) || 0,
        lng: Number(body.lng) || 0,
        neededPlayers: Number(body.neededPlayers) || 1,
        date: body.date,
        time: body.time,
        note: body.note || null,
        status: 'OPEN',
      },
    });

    return NextResponse.json({
      success: true,
      post: { ...created, note: created.note || undefined, createdAt: created.createdAt.toISOString() },
    });
  } catch (error) {
    console.error('Error in POST /api/team-posts:', error);
    return NextResponse.json({ success: false, message: 'Failed to create team post' }, { status: 500 });
  }
}
