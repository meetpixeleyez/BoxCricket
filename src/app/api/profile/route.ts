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
    const { name, photoUrl, city, homeArea, playingRole, skillLevel, paymentSettings } = body as {
      name?: string;
      photoUrl?: string | null;
      city?: string;
      homeArea?: string;
      playingRole?: string;
      skillLevel?: string;
      paymentSettings?: {
        upiId?: string;
        upiName?: string;
        qrImageUrl?: string;
        advanceEnabled?: boolean;
        advanceType?: 'PERCENT' | 'FIXED';
        advanceValue?: number;
        refundTiers?: any[];
      };
    };

    const updateData: {
      name?: string;
      photoUrl?: string | null;
      city?: string;
      playingRole?: any;
      skillLevel?: any;
      homeArea?: string;
    } = {};
    if (typeof name === 'string' && name.trim().length > 0) {
      updateData.name = name.trim();
    }
    if (photoUrl !== undefined) {
      updateData.photoUrl = photoUrl;
    }
    if (typeof city === 'string' && city.trim().length > 0) {
      updateData.city = city.trim();
    }
    if (playingRole) {
      updateData.playingRole = playingRole;
    }
    if (skillLevel) {
      updateData.skillLevel = skillLevel;
    }
    if (typeof homeArea === 'string' && homeArea.trim().length > 0) {
      updateData.homeArea = homeArea.trim();
    }

    const updatedUser = await prisma.user.update({
      where: { id: payload.userId },
      data: updateData,
    });

    if (paymentSettings && payload.role === 'OWNER') {
      await prisma.ownerPaymentSettings.upsert({
        where: { ownerId: payload.userId },
        update: {
          ...(paymentSettings.upiId !== undefined ? { upiId: paymentSettings.upiId } : {}),
          ...(paymentSettings.upiName !== undefined ? { upiName: paymentSettings.upiName } : {}),
          ...(paymentSettings.qrImageUrl !== undefined ? { qrImageUrl: paymentSettings.qrImageUrl } : {}),
          ...(paymentSettings.advanceEnabled !== undefined ? { advanceEnabled: Boolean(paymentSettings.advanceEnabled) } : {}),
          ...(paymentSettings.advanceType ? { advanceType: paymentSettings.advanceType } : {}),
          ...(paymentSettings.advanceValue !== undefined ? { advanceValue: Number(paymentSettings.advanceValue) } : {}),
          ...(Array.isArray(paymentSettings.refundTiers) ? { refundTiers: paymentSettings.refundTiers } : {}),
        },
        create: {
          ownerId: payload.userId,
          upiId: paymentSettings.upiId || '',
          upiName: paymentSettings.upiName || updatedUser.name,
          qrImageUrl: paymentSettings.qrImageUrl || '',
          advanceEnabled: paymentSettings.advanceEnabled ?? true,
          advanceType: paymentSettings.advanceType || 'PERCENT',
          advanceValue: Number(paymentSettings.advanceValue) || 30,
          refundTiers: Array.isArray(paymentSettings.refundTiers)
            ? paymentSettings.refundTiers
            : [
                { hoursBefore: 12, refundPercent: 30 },
                { hoursBefore: 3, refundPercent: 20 },
                { hoursBefore: 0, refundPercent: 0 },
              ],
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
