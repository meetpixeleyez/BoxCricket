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

    if (body.action === 'SCORE') {
      const { winnerTeamId, scoreA, scoreB } = body;
      const existing = await prisma.challenge.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ success: false, message: 'Challenge not found' }, { status: 404 });

      const updated = await prisma.challenge.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          matchResult: {
            winnerTeamId,
            teamAScore: scoreA,
            teamBScore: scoreB,
            confirmedByA: true,
            confirmedByB: true,
          },
        },
      });

      // Update both teams' matchesPlayed and winner's matchesWon
      const teamIds = [existing.fromTeamId, existing.toTeamId].filter(Boolean);
      for (const tId of teamIds) {
        await prisma.team
          .update({
            where: { id: tId },
            data: {
              matchesPlayed: { increment: 1 },
              ...(tId === winnerTeamId ? { matchesWon: { increment: 1 } } : {}),
            },
          })
          .catch(() => null);
      }

      return NextResponse.json({ success: true, challenge: updated });
    }

    const { status, counterDate, counterTime } = body;
    const updated = await prisma.challenge.update({
      where: { id },
      data: {
        status,
        ...(counterDate !== undefined ? { counterDate } : {}),
        ...(counterTime !== undefined ? { counterTime } : {}),
      },
    });

    return NextResponse.json({ success: true, challenge: updated });
  } catch (error) {
    console.error('Error in PATCH /api/challenges/[id]:', error);
    return NextResponse.json({ success: false, message: 'Failed to update challenge' }, { status: 500 });
  }
}
