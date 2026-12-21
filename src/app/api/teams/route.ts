import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const teams = await prisma.team.findMany({
      include: { captain: { select: { name: true, phone: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      teams: teams.map((t) => ({
        id: t.id,
        name: t.name,
        captainId: t.captainId,
        captainName: t.captain?.name || 'Captain',
        captainPhone: t.captain?.phone || '',
        city: t.city,
        area: t.area,
        members: Array.isArray(t.members) ? t.members : [],
        matchesPlayed: t.matchesPlayed,
        matchesWon: t.matchesWon,
        createdAt: t.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/teams:', error);
    return NextResponse.json({ success: false, message: 'Failed to load teams' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });

    const body = await req.json();
    const created = await prisma.team.create({
      data: {
        name: body.name,
        captainId: payload.userId,
        city: body.city || 'Surat',
        area: body.area,
        members: Array.isArray(body.members) ? body.members : [],
      },
      include: { captain: { select: { name: true, phone: true } } },
    });

    return NextResponse.json({
      success: true,
      team: {
        id: created.id,
        name: created.name,
        captainId: created.captainId,
        captainName: created.captain?.name || 'Captain',
        captainPhone: created.captain?.phone || '',
        city: created.city,
        area: created.area,
        members: Array.isArray(created.members) ? created.members : [],
        matchesPlayed: created.matchesPlayed,
        matchesWon: created.matchesWon,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in POST /api/teams:', error);
    return NextResponse.json({ success: false, message: 'Failed to create team' }, { status: 500 });
  }
}
