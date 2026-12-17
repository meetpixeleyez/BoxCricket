import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { mapDbGroundToClient } from '@/lib/groundMapper';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId) {
      return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });
    }

    const groundId = params.id;
    const existing = await prisma.ground.findUnique({
      where: { id: groundId },
    });

    if (!existing) {
      return NextResponse.json({ success: false, message: 'Ground not found' }, { status: 404 });
    }

    if (payload.role !== 'ADMIN' && existing.ownerId !== payload.userId) {
      return NextResponse.json(
        { success: false, message: 'You do not have permission to edit this ground.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      name,
      description,
      phone,
      addressLine,
      area,
      city,
      state,
      pincode,
      lat,
      lng,
      amenities,
      images,
      status,
      boxes,
      paymentSettings,
    } = body;

    const scalarUpdate: any = {};
    if (typeof name === 'string' && name.trim()) scalarUpdate.name = name.trim();
    if (typeof description === 'string') scalarUpdate.description = description.trim();
    if (typeof phone === 'string' && phone.trim()) scalarUpdate.phone = phone.trim();
    if (typeof addressLine === 'string' && addressLine.trim()) scalarUpdate.addressLine = addressLine.trim();
    if (typeof area === 'string' && area.trim()) scalarUpdate.area = area.trim().replace(/,\s*surat$/i, '');
    if (typeof city === 'string' && city.trim()) scalarUpdate.city = city.trim();
    if (typeof state === 'string' && state.trim()) scalarUpdate.state = state.trim();
    if (typeof pincode === 'string') scalarUpdate.pincode = pincode.trim();
    if (typeof lat === 'number' && !isNaN(lat)) scalarUpdate.lat = lat;
    if (typeof lng === 'number' && !isNaN(lng)) scalarUpdate.lng = lng;
    if (Array.isArray(amenities)) scalarUpdate.amenities = amenities;
    if (Array.isArray(images)) scalarUpdate.images = images;
    if (status && payload.role === 'ADMIN') scalarUpdate.status = status;

    await prisma.ground.update({
      where: { id: groundId },
      data: scalarUpdate,
    });

    if (paymentSettings) {
      await prisma.ownerPaymentSettings.upsert({
        where: { ownerId: existing.ownerId },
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
          ownerId: existing.ownerId,
          upiId: paymentSettings.upiId || '',
          upiName: paymentSettings.upiName || existing.name,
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

    if (Array.isArray(boxes)) {
      await prisma.box.deleteMany({ where: { groundId } });
      for (const b of boxes) {
        await prisma.box.create({
          data: {
            groundId,
            name: b.name || 'Box A',
            type: b.type || 'THREE_SIXTY',
            widthFt: Number(b.widthFt) || 100,
            heightFt: Number(b.heightFt) || 40,
            maxPlayers: Number(b.maxPlayers) || 14,
            basePrice: Number(b.basePrice) || 900,
            slotMinutes: Number(b.slotMinutes) || 60,
            images: Array.isArray(b.images) ? b.images : [],
            schedules: Array.isArray(b.schedules) && b.schedules.length > 0
              ? b.schedules
              : [{ dayOfWeek: 1, openTime: '06:00', closeTime: '23:59', pricePerHour: Number(b.basePrice) || 900 }],
            isActive: b.isActive !== false,
          },
        });
      }
    }

    const updated = await prisma.ground.findUnique({
      where: { id: groundId },
      include: {
        owner: { select: { name: true, phone: true, paymentSettings: true } },
        boxes: true,
      },
    });

    return NextResponse.json({
      success: true,
      ground: updated ? mapDbGroundToClient(updated) : null,
    });
  } catch (error) {
    console.error('Error updating ground in PATCH /api/grounds/[id]:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update ground in database' },
      { status: 500 }
    );
  }
}
