import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, signAuthToken, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { UserRole } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      );
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId || !payload?.phone) {
      return NextResponse.json(
        { success: false, message: 'Invalid session' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { targetRole } = body as { targetRole?: UserRole };

    if (!targetRole || !['PLAYER', 'OWNER', 'ADMIN'].includes(targetRole)) {
      return NextResponse.json(
        { success: false, message: 'Invalid target role.' },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: {
        phone_role: {
          phone: payload.phone,
          role: targetRole,
        },
      },
    });

    if (!targetUser || targetUser.isBlocked) {
      return NextResponse.json(
        {
          success: false,
          message: `No ${targetRole.toLowerCase()} account exists for this phone number.`,
        },
        { status: 404 }
      );
    }

    const allAccounts = await prisma.user.findMany({
      where: { phone: payload.phone, isBlocked: false },
      select: { role: true },
    });

    const newToken = await signAuthToken({
      userId: targetUser.id,
      phone: targetUser.phone,
      role: targetUser.role,
      name: targetUser.name,
    });

    const response = NextResponse.json({
      success: true,
      availableRoles: allAccounts.map((a) => a.role),
      user: {
        id: targetUser.id,
        phone: targetUser.phone,
        name: targetUser.name,
        role: targetUser.role,
        city: targetUser.city,
        photoUrl: targetUser.photoUrl,
        playerProfile: {
          playingRole: targetUser.playingRole,
          skillLevel: targetUser.skillLevel,
          homeArea: targetUser.homeArea,
        },
      },
    });

    response.cookies.set(COOKIE_NAME, newToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    console.error('Error in /api/auth/switch-role:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to switch role' },
      { status: 500 }
    );
  }
}
