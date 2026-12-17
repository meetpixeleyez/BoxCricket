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
        boxes: true,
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

    const body = await req.json();
    const {
      name,
      description = '',
      phone,
      addressLine,
      area,
      city = 'Surat',
      state = 'Gujarat',
      pincode = '394101',
      lat = 21.245,
      lng = 72.889,
      amenities = [],
      images = [],
      boxes = [],
      paymentSettings,
    } = body;

    if (!name?.trim() || !addressLine?.trim() || !area?.trim()) {
      return NextResponse.json(
        { success: false, message: 'Ground name, area, and street address are required.' },
        { status: 400 }
      );
    }

    const cleanArea = area.trim().replace(/,\s*surat$/i, '');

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

    const created = await prisma.ground.create({
      data: {
        ownerId: payload.userId,
        name: name.trim(),
        description: description.trim() || `Box cricket arena in ${cleanArea}, ${city}`,
        phone: (phone || payload.phone).toString(),
        addressLine: addressLine.trim(),
        area: cleanArea,
        city,
        state,
        pincode: pincode || '394101',
        lat: Number(lat) || 21.245,
        lng: Number(lng) || 72.889,
        amenities: Array.isArray(amenities) ? amenities : [],
        images: Array.isArray(images) ? images : [],
        status: payload.role === 'ADMIN' ? 'VERIFIED' : 'PENDING',
        boxes: {
          create: (Array.isArray(boxes) ? boxes : []).map((b: any) => ({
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
          })),
        },
      },
      include: {
        owner: { select: { name: true, phone: true, paymentSettings: true } },
        boxes: true,
      },
    });

    return NextResponse.json({
      success: true,
      ground: mapDbGroundToClient(created),
    });
  } catch (error) {
    console.error('Error creating ground in POST /api/grounds:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to save ground to database' },
      { status: 500 }
    );
  }
}
