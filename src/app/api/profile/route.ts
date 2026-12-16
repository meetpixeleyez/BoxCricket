import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function PATCH(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      );
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId) {
      return NextResponse.json(
        { success: false, message: 'Invalid session' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { name, photoUrl, city, homeArea, playingRole, skillLevel } = body as {
      name?: string;
      photoUrl?: string | null;
      city?: string;
      homeArea?: string;
      playingRole?: string;
      skillLevel?: string;
    };

    const updateData: { name?: string; photoUrl?: string | null; city?: string } = {};
    if (typeof name === 'string' && name.trim().length > 0) {
      updateData.name = name.trim();
    }
    if (photoUrl !== undefined) {
      updateData.photoUrl = photoUrl;
    }
    if (typeof city === 'string' && city.trim().length > 0) {
      updateData.city = city.trim();
    }

    const updatedUser = await prisma.user.update({
      where: { id: payload.userId },
      data: updateData,
      include: { playerProfile: true },
    });

    if (playingRole || skillLevel || (typeof homeArea === 'string' && homeArea.trim().length > 0)) {
      await prisma.playerProfile.upsert({
        where: { userId: payload.userId },
        update: {
          ...(playingRole ? { playingRole: playingRole as any } : {}),
          ...(skillLevel ? { skillLevel: skillLevel as any } : {}),
          ...(typeof homeArea === 'string' && homeArea.trim().length > 0 ? { homeArea: homeArea.trim() } : {}),
        },
        create: {
          userId: payload.userId,
          playingRole: (playingRole as any) || 'ALL_ROUNDER',
          skillLevel: (skillLevel as any) || 'INTERMEDIATE',
          homeArea: (typeof homeArea === 'string' && homeArea.trim().length > 0) ? homeArea.trim() : 'Adajan',
        },
      });
    }

    return NextResponse.json({
      success: true,
      user: {
        id: updatedUser.id,
        phone: updatedUser.phone,
        name: updatedUser.name,
        role: updatedUser.role,
        city: updatedUser.city,
        photoUrl: updatedUser.photoUrl,
      },
    });
  } catch (error) {
    console.error('Error updating profile in /api/profile:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update profile' },
      { status: 500 }
    );
  }
}
