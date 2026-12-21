import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

import { mapDbGroundToClient } from '@/lib/groundMapper';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const dbGrounds = await prisma.ground.findMany({
      include: {
        owner: { select: { name: true, phone: true, paymentSettings: true } },
        boxes: { where: { isActive: true } },
        reviews: { select: { rating: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      grounds: dbGrounds.map(mapDbGroundToClient),
    });
  } catch (error) {
    console.error('Error fetching grounds in GET /api/grounds:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to load grounds' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId || (payload.role !== 'OWNER' && payload.role !== 'ADMIN')) {
      return NextResponse.json(
        { success: false, message: 'Only verified owners or admins can register grounds.' },
        { status: 403 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, isBlocked: true },
    });
    if (!dbUser) {
      return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });
    }
    if (dbUser.isBlocked) {
      return NextResponse.json(
        { success: false, message: 'Your account is blocked. Please contact support.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      name,
      description = '',
      phone,
      addressLine,
      area,
      city = 'Surat',
      state = '',
      mapUrl = '',
      amenities = [],
      images = [],
      boxes = [],
      paymentSettings,
    } = body;

    if (!name?.trim() || !addressLine?.trim() || !area?.trim() || !city?.trim() || !state?.trim()) {
      return NextResponse.json(
        { success: false, message: 'Ground name, street address, area, city, and state are required.' },
        { status: 400 }
      );
    }

    const rawPhone = (phone || payload.phone || '').toString().replace(/\D/g, '');
    const tenDigitPhone = rawPhone.length === 12 && rawPhone.startsWith('91') ? rawPhone.slice(2) : rawPhone.slice(-10);
    if (tenDigitPhone.length !== 10) {
      return NextResponse.json(
        { success: false, message: 'A valid 10-digit contact phone number is required.' },
        { status: 400 }
      );
    }

    if (typeof mapUrl !== 'string' || !/^https?:\/\/.+/i.test(mapUrl.trim())) {
      return NextResponse.json(
        { success: false, message: 'A valid Google Maps URL (starting with http:// or https://) is required.' },
        { status: 400 }
      );
    }

    if (!Array.isArray(boxes) || boxes.length === 0) {
      return NextResponse.json(
        { success: false, message: 'At least 1 pitch / box is required to register a ground.' },
        { status: 400 }
      );
    }

    const VALID_TURF_TYPES = new Set(['OPEN', 'CLOSED', 'THREE_SIXTY']);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (!b?.name?.trim() || !(Number(b.widthFt) > 0) || !(Number(b.heightFt) > 0) || !(Number(b.basePrice) > 0)) {
        return NextResponse.json(
          { success: false, message: `Box #${i + 1} must have a valid name, dimensions (> 0), and base price (> 0).` },
          { status: 400 }
        );
      }
      if (b.type !== undefined && !VALID_TURF_TYPES.has(b.type)) {
        return NextResponse.json(
          { success: false, message: `Box #${i + 1} has an invalid turf type.` },
          { status: 400 }
        );
      }
      if (b.slotMinutes !== undefined && !(Number(b.slotMinutes) > 0)) {
        return NextResponse.json(
          { success: false, message: `Box #${i + 1} must have a valid slot duration (> 0).` },
          { status: 400 }
        );
      }
      if (b.maxPlayers !== undefined && !(Number(b.maxPlayers) > 0)) {
        return NextResponse.json(
          { success: false, message: `Box #${i + 1} must have a valid max players count (> 0).` },
          { status: 400 }
        );
      }
      if (Array.isArray(b.schedules)) {
        for (const s of b.schedules) {
          if (s?.openTime && s?.closeTime && s.openTime === s.closeTime) {
            return NextResponse.json(
              { success: false, message: `Box #${i + 1} opening and closing times cannot be identical.` },
              { status: 400 }
            );
          }
          for (const rateKey of ['pricePerHour', 'dayRate', 'nightRate', 'weekendRate'] as const) {
            if (s?.[rateKey] !== undefined && !(Number(s[rateKey]) > 0)) {
              return NextResponse.json(
                { success: false, message: `Box #${i + 1} must have valid hourly rates (> 0).` },
                { status: 400 }
              );
            }
          }
        }
      }
    }

    if (Array.isArray(images)) {
      if (images.length > 12) {
        return NextResponse.json(
          { success: false, message: 'Maximum 12 ground photos are allowed.' },
          { status: 400 }
        );
      }
      if (images.some((u) => typeof u !== 'string' || !/^https?:\/\/.+/i.test(u.trim()))) {
        return NextResponse.json(
          { success: false, message: 'All ground photo URLs must be valid http(s) links.' },
          { status: 400 }
        );
      }
    }

    if (paymentSettings?.upiId !== undefined) {
      const cleanUpi = String(paymentSettings.upiId).trim();
      if (!cleanUpi || !/^[\w.\-_]{2,256}@[a-zA-Z0-9]{2,64}$/.test(cleanUpi)) {
        return NextResponse.json(
          { success: false, message: 'Please provide a valid UPI ID (e.g. yourname@okicici).' },
          { status: 400 }
        );
      }
    }

    if (paymentSettings) {
      const advType = paymentSettings.advanceType || 'PERCENT';
      if (advType !== 'PERCENT' && advType !== 'FIXED') {
        return NextResponse.json(
          { success: false, message: 'Invalid advance payment type.' },
          { status: 400 }
        );
      }
      if (paymentSettings.advanceValue !== undefined) {
        const advVal = Number(paymentSettings.advanceValue);
        if (!Number.isFinite(advVal) || advVal < 0 || (advType === 'PERCENT' && advVal > 100)) {
          return NextResponse.json(
            {
              success: false,
              message:
                advType === 'PERCENT'
                  ? 'Advance value must be between 0 and 100%.'
                  : 'Fixed advance amount must be 0 or greater.',
            },
            { status: 400 }
          );
        }
      }
      if (Array.isArray(paymentSettings.refundTiers)) {
        for (const tier of paymentSettings.refundTiers) {
          const hrs = Number(tier?.hoursBefore);
          const pct = Number(tier?.refundPercent);
          if (!Number.isFinite(hrs) || hrs < 0 || !Number.isFinite(pct) || pct < 0 || pct > 100) {
            return NextResponse.json(
              { success: false, message: 'Refund policy tiers must have valid hours (>= 0) and percentage (0-100).' },
              { status: 400 }
            );
          }
        }
      }
    }

    const cleanArea = area.trim();
    const cleanCity = city.trim();
    const cleanState = state.trim();
    const formattedPhone = `+91 ${tenDigitPhone}`;

    const duplicate = await prisma.ground.findFirst({
      where: {
        ownerId: payload.userId,
        name: { equals: name.trim(), mode: 'insensitive' },
        area: { equals: cleanArea, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      return NextResponse.json(
        { success: false, message: 'You already have a ground registered with this name in this area.' },
        { status: 409 }
      );
    }

    const savedGround = await prisma.$transaction(async (tx) => {
      const created = await tx.ground.create({
        data: {
          ownerId: payload.userId,
          name: name.trim(),
          description: description.trim() || `Box cricket arena in ${cleanArea}, ${cleanCity}`,
          phone: formattedPhone,
          addressLine: addressLine.trim(),
          area: cleanArea,
          city: cleanCity,
          state: cleanState,
          mapUrl: typeof mapUrl === 'string' && mapUrl.trim() ? mapUrl.trim() : null,
          amenities: Array.isArray(amenities) ? amenities : [],
          images: Array.isArray(images) ? images : [],
          boxes: {
            create: (Array.isArray(boxes) ? boxes : []).map((b: any) => ({
              name: b.name || 'Box A',
              type: b.type || 'THREE_SIXTY',
              widthFt: Number(b.widthFt) || 100,
              heightFt: Number(b.heightFt) || 40,
              maxPlayers: Number(b.maxPlayers) || 14,
              basePrice: Number(b.basePrice) || 0,
              slotMinutes: Number(b.slotMinutes) || 60,
              images: Array.isArray(b.images) ? b.images : [],
              schedules: Array.isArray(b.schedules) && b.schedules.length > 0
                ? b.schedules
                : [{ dayOfWeek: 1, openTime: '06:00', closeTime: '23:59', pricePerHour: Number(b.basePrice) || 0 }],
              isActive: b.isActive !== false,
            })),
          },
        },
        include: {
          owner: { select: { name: true, phone: true, paymentSettings: true } },
          boxes: { where: { isActive: true } },
        },
      });

      if (paymentSettings) {
        await tx.ownerPaymentSettings.upsert({
          where: { ownerId: payload.userId },
          update: {
            ...(paymentSettings.upiId !== undefined ? { upiId: String(paymentSettings.upiId).trim() } : {}),
            ...(paymentSettings.upiName !== undefined ? { upiName: String(paymentSettings.upiName).trim() } : {}),
            ...(paymentSettings.qrImageUrl !== undefined ? { qrImageUrl: paymentSettings.qrImageUrl } : {}),
            ...(paymentSettings.advanceEnabled !== undefined ? { advanceEnabled: Boolean(paymentSettings.advanceEnabled) } : {}),
            ...(paymentSettings.advanceType ? { advanceType: paymentSettings.advanceType } : {}),
            ...(paymentSettings.advanceValue !== undefined ? { advanceValue: Number(paymentSettings.advanceValue) } : {}),
            ...(Array.isArray(paymentSettings.refundTiers) ? { refundTiers: paymentSettings.refundTiers } : {}),
          },
          create: {
            ownerId: payload.userId,
            upiId: paymentSettings.upiId ? String(paymentSettings.upiId).trim() : '',
            upiName: paymentSettings.upiName ? String(paymentSettings.upiName).trim() : name.trim(),
            qrImageUrl: paymentSettings.qrImageUrl || '',
            advanceEnabled: paymentSettings.advanceEnabled ?? true,
            advanceType: paymentSettings.advanceType || 'PERCENT',
            advanceValue: paymentSettings.advanceValue !== undefined ? Number(paymentSettings.advanceValue) : 30,
            refundTiers: Array.isArray(paymentSettings.refundTiers) ? paymentSettings.refundTiers : [],
          },
        });
      }

      const refreshed = await tx.ground.findUnique({
        where: { id: created.id },
        include: {
          owner: { select: { name: true, phone: true, paymentSettings: true } },
          boxes: { where: { isActive: true } },
        },
      });

      return refreshed || created;
    });

    return NextResponse.json({
      success: true,
      ground: mapDbGroundToClient(savedGround),
    });
  } catch (error) {
    console.error('Error creating ground in POST /api/grounds:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to save ground to database' },
      { status: 500 }
    );
  }
}
