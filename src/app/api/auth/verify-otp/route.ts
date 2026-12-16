import { NextRequest, NextResponse } from 'next/server';
import { verifyOTP, signAuthToken, COOKIE_NAME, normalizePhone } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { UserRole } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { phone, otp, name, role, city = 'Surat', mode } = body as {
      phone?: string;
      otp?: string | number;
      name?: string;
      role?: UserRole;
      city?: string;
      mode?: 'LOGIN' | 'SIGNUP';
    };

    if (!phone || !otp) {
      return NextResponse.json(
        { success: false, message: 'Phone number and OTP are required.' },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizePhone(phone);
    const validRole: UserRole | undefined =
      role && ['PLAYER', 'OWNER', 'ADMIN'].includes(role) ? (role as UserRole) : undefined;

    // ── SIGNUP FLOW (explicit role + name) ────────────────────────────────────
    if (mode === 'SIGNUP' || (name && name.trim().length > 0 && validRole)) {
      const otpVerification = verifyOTP(normalizedPhone, otp.toString(), true);
      if (!otpVerification.success) {
        return NextResponse.json(
          { success: false, message: otpVerification.message },
          { status: 400 }
        );
      }

      const targetRole = validRole || UserRole.PLAYER;
      const existing = await prisma.user.findUnique({
        where: { phone_role: { phone: normalizedPhone, role: targetRole } },
      });

      if (existing) {
        return NextResponse.json(
          {
            success: false,
            message: `A ${targetRole.toLowerCase()} account with this phone number already exists. Please sign in.`,
          },
          { status: 409 }
        );
      }

      if (!name || name.trim().length === 0) {
        return NextResponse.json(
          { success: false, message: 'Full name is required to register.' },
          { status: 400 }
        );
      }

      const feeFreeUntil = new Date();
      feeFreeUntil.setMonth(feeFreeUntil.getMonth() + 3);

      const user = await prisma.user.create({
        data: {
          phone: normalizedPhone,
          name: name.trim(),
          role: targetRole,
          city: city || 'Surat',
          feeFreeUntil: targetRole === UserRole.OWNER ? feeFreeUntil : null,
          playerProfile:
            targetRole === UserRole.PLAYER
              ? {
                  create: {
                    playingRole: 'ALL_ROUNDER',
                    skillLevel: 'INTERMEDIATE',
                    homeArea: 'Adajan',
                  },
                }
              : undefined,
        },
        include: { playerProfile: true },
      });

      const allAccounts = await prisma.user.findMany({
        where: { phone: normalizedPhone, isBlocked: false },
        select: { role: true },
      });
      const availableRoles = allAccounts.map((a) => a.role);

      const token = await signAuthToken({
        userId: user.id,
        phone: user.phone,
        role: user.role,
        name: user.name,
      });

      const response = NextResponse.json({
        success: true,
        isNewUser: false,
        availableRoles,
        user: {
          id: user.id,
          phone: user.phone,
          name: user.name,
          role: user.role,
          city: user.city,
          photoUrl: user.photoUrl,
          playerProfile: user.playerProfile,
        },
      });

      response.cookies.set(COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 30 * 24 * 60 * 60,
      });
      return response;
    }

    // ── LOGIN FLOW ────────────────────────────────────────────────────────────
    const accounts = await prisma.user.findMany({
      where: { phone: normalizedPhone, isBlocked: false },
      include: { playerProfile: true },
    });

    if (accounts.length === 0) {
      const otpCheck = verifyOTP(normalizedPhone, otp.toString(), true);
      if (!otpCheck.success) {
        return NextResponse.json(
          { success: false, message: otpCheck.message },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        isNewUser: true,
        phone: normalizedPhone,
        message: 'OTP verified. Please complete your registration.',
      });
    }

    // If user has multiple accounts on this phone and hasn't picked one yet, ask them to choose
    if (accounts.length > 1 && !validRole) {
      const otpCheck = verifyOTP(normalizedPhone, otp.toString(), false);
      if (!otpCheck.success) {
        return NextResponse.json(
          { success: false, message: otpCheck.message },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        requiresRoleSelection: true,
        availableRoles: accounts.map((a) => a.role),
        phone: normalizedPhone,
      });
    }

    const otpVerification = verifyOTP(normalizedPhone, otp.toString(), true);
    if (!otpVerification.success) {
      return NextResponse.json(
        { success: false, message: otpVerification.message },
        { status: 400 }
      );
    }

    const user = validRole
      ? accounts.find((a) => a.role === validRole)
      : accounts[0];

    if (!user) {
      return NextResponse.json({
        success: true,
        isNewUser: true,
        phone: normalizedPhone,
        message: 'No account found for this role. Please complete your registration.',
      });
    }

    const availableRoles = accounts.map((a) => a.role);

    const token = await signAuthToken({
      userId: user.id,
      phone: user.phone,
      role: user.role,
      name: user.name,
    });

    const response = NextResponse.json({
      success: true,
      isNewUser: false,
      availableRoles,
      user: {
        id: user.id,
        phone: user.phone,
        name: user.name,
        role: user.role,
        city: user.city,
        photoUrl: user.photoUrl,
        playerProfile: user.playerProfile,
      },
    });

    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    console.error('Error in verify-otp:', error);
    return NextResponse.json(
      { success: false, message: 'Verification failed. Please try again.' },
      { status: 500 }
    );
  }
}
