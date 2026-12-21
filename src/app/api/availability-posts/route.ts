import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const posts = await prisma.availabilityPost.findMany({
      include: { player: { select: { name: true, phone: true, photoUrl: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      posts: posts.map((p) => ({
        id: p.id,
        playerId: p.playerId,
        playerName: p.player?.name || 'Player',
        playerPhone: p.player?.phone || '',
        playerPhoto: p.player?.photoUrl || undefined,
        role: p.role,
        skill: p.skill,
        date: p.date,
        timeWindow: p.timeWindow,
        centerArea: p.centerArea,
        lat: p.lat,
        lng: p.lng,
        radiusKm: p.radiusKm,
        note: p.note || undefined,
        status: p.status,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/availability-posts:', error);
    return NextResponse.json({ success: false, message: 'Failed to load posts' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }
    const payload = await verifyAuthToken(token);
    if (!payload?.userId) {
      return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });
    }

    const body = await req.json();
    const created = await prisma.availabilityPost.create({
      data: {
        playerId: payload.userId,
        role: body.role || 'ALL_ROUNDER',
        skill: body.skill || 'INTERMEDIATE',
        date: body.date,
        timeWindow: body.timeWindow,
        centerArea: body.centerArea,
        lat: Number(body.lat) || 0,
        lng: Number(body.lng) || 0,
        radiusKm: Number(body.radiusKm) || 5,
        note: body.note || null,
        status: 'ACTIVE',
      },
      include: { player: { select: { name: true, phone: true, photoUrl: true } } },
    });

    return NextResponse.json({
      success: true,
      post: {
        id: created.id,
        playerId: created.playerId,
        playerName: created.player?.name || 'Player',
        playerPhone: body.playerPhone?.trim() || created.player?.phone || '',
        playerPhoto: created.player?.photoUrl || undefined,
        role: created.role,
        skill: created.skill,
        date: created.date,
        timeWindow: created.timeWindow,
        centerArea: created.centerArea,
        lat: created.lat,
        lng: created.lng,
        radiusKm: created.radiusKm,
        note: created.note || undefined,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in POST /api/availability-posts:', error);
    return NextResponse.json({ success: false, message: 'Failed to create post' }, { status: 500 });
  }
}
