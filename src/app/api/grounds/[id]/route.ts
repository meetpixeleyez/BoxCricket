import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { mapDbGroundToClient } from '@/lib/groundMapper';
import { deleteCloudinaryImages } from '@/lib/cloudinary';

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
      mapUrl,
      amenities,
      images,
      boxes,
      paymentSettings,
    } = body;

    const scalarUpdate: any = {};
    if (typeof name === 'string' && name.trim()) scalarUpdate.name = name.trim();
    if (typeof description === 'string') scalarUpdate.description = description.trim();
    if (typeof phone === 'string' && phone.trim()) {
      const rawPhone = phone.replace(/\D/g, '');
      const tenDigitPhone = rawPhone.length === 12 && rawPhone.startsWith('91') ? rawPhone.slice(2) : rawPhone.slice(-10);
      if (tenDigitPhone.length !== 10) {
        return NextResponse.json(
          { success: false, message: 'A valid 10-digit contact phone number is required.' },
          { status: 400 }
        );
      }
      scalarUpdate.phone = `+91 ${tenDigitPhone}`;
    }
    if (typeof addressLine === 'string' && addressLine.trim()) scalarUpdate.addressLine = addressLine.trim();
    if (typeof area === 'string' && area.trim()) scalarUpdate.area = area.trim();
    if (typeof city === 'string' && city.trim()) scalarUpdate.city = city.trim();
    if (typeof state === 'string' && state.trim()) scalarUpdate.state = state.trim();
    if (typeof mapUrl === 'string') {
      const trimmedMap = mapUrl.trim();
      if (trimmedMap && !/^https?:\/\/.+/i.test(trimmedMap)) {
        return NextResponse.json(
          { success: false, message: 'Please provide a valid Google Maps URL starting with http:// or https://.' },
          { status: 400 }
        );
      }
      scalarUpdate.mapUrl = trimmedMap || null;
    }
    if (Array.isArray(amenities)) scalarUpdate.amenities = amenities;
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
      scalarUpdate.images = images;
    }

    const nextName = scalarUpdate.name ?? existing.name;
    const nextArea = scalarUpdate.area ?? existing.area;
    if (scalarUpdate.name || scalarUpdate.area) {
      const duplicate = await prisma.ground.findFirst({
        where: {
          id: { not: groundId },
          ownerId: existing.ownerId,
          name: { equals: nextName, mode: 'insensitive' },
          area: { equals: nextArea, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'You already have a ground registered with this name in this area.' },
          { status: 409 }
        );
      }
    }

    const VALID_TURF_TYPES = new Set(['OPEN', 'CLOSED', 'THREE_SIXTY']);
    if (Array.isArray(boxes)) {
      if (boxes.length === 0) {
        return NextResponse.json(
          { success: false, message: 'At least 1 active pitch / box is required.' },
          { status: 400 }
        );
      }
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

    const updated = await prisma.$transaction(async (tx) => {
      await tx.ground.update({
        where: { id: groundId },
        data: scalarUpdate,
      });

      if (paymentSettings) {
        await tx.ownerPaymentSettings.upsert({
          where: { ownerId: existing.ownerId },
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
            ownerId: existing.ownerId,
            upiId: paymentSettings.upiId ? String(paymentSettings.upiId).trim() : '',
            upiName: paymentSettings.upiName ? String(paymentSettings.upiName).trim() : existing.name,
            qrImageUrl: paymentSettings.qrImageUrl || '',
            advanceEnabled: paymentSettings.advanceEnabled ?? true,
            advanceType: paymentSettings.advanceType || 'PERCENT',
            advanceValue: paymentSettings.advanceValue !== undefined ? Number(paymentSettings.advanceValue) : 30,
            refundTiers: Array.isArray(paymentSettings.refundTiers)
              ? paymentSettings.refundTiers
              : [],
          },
        });
      }

      if (Array.isArray(boxes)) {
        const existingBoxes = await tx.box.findMany({
          where: { groundId },
          select: { id: true },
        });
        const existingBoxIds = new Set(existingBoxes.map((b) => b.id));
        const keptBoxIds = new Set<string>();

        for (const b of boxes) {
          const boxData = {
            name: b.name || 'Box A',
            type: b.type || 'THREE_SIXTY',
            widthFt: Number(b.widthFt) || 100,
            heightFt: Number(b.heightFt) || 40,
            maxPlayers: Number(b.maxPlayers) || 14,
            basePrice: Number(b.basePrice) || 0,
            slotMinutes: Number(b.slotMinutes) || 60,
            images: Array.isArray(b.images) ? b.images : [],
            schedules:
              Array.isArray(b.schedules) && b.schedules.length > 0
                ? b.schedules
                : [{ dayOfWeek: 1, openTime: '06:00', closeTime: '23:59', pricePerHour: Number(b.basePrice) || 0 }],
            isActive: b.isActive !== false,
          };

          if (typeof b.id === 'string' && existingBoxIds.has(b.id)) {
            await tx.box.update({
              where: { id: b.id },
              data: boxData,
            });
            keptBoxIds.add(b.id);
          } else {
            await tx.box.create({
              data: {
                groundId,
                ...boxData,
              },
            });
          }
        }

        // Safely remove or deactivate boxes that were removed by the owner
        for (const existingId of Array.from(existingBoxIds)) {
          if (keptBoxIds.has(existingId)) continue;
          const bookingCount = await tx.booking.count({
            where: { boxId: existingId },
          });
          if (bookingCount > 0) {
            // Preserve historical bookings by soft-deactivating instead of hard-deleting
            await tx.box.update({
              where: { id: existingId },
              data: { isActive: false },
            });
          } else {
            await tx.box.delete({ where: { id: existingId } });
          }
        }
      }

      return tx.ground.findUnique({
        where: { id: groundId },
        include: {
          owner: { select: { name: true, phone: true, paymentSettings: true } },
          boxes: { where: { isActive: true } },
          reviews: { select: { rating: true } },
        },
      });
    });

    // Sync Cloudinary after DB transaction succeeds: remove any previously saved ground images that were deleted
    if (Array.isArray(images)) {
      const oldImages = Array.isArray(existing.images)
        ? existing.images.filter((u): u is string => typeof u === 'string')
        : [];
      const newImageSet = new Set(images.filter((u): u is string => typeof u === 'string'));
      if (Array.isArray(boxes)) {
        for (const b of boxes) {
          if (Array.isArray(b?.images)) {
            for (const bu of b.images) {
              if (typeof bu === 'string') newImageSet.add(bu);
            }
          }
        }
      }
      const removedUrls = oldImages.filter((url) => !newImageSet.has(url));
      if (removedUrls.length > 0) {
        // Fire-and-forget cleanup so DB response isn't delayed, while ensuring Cloudinary stays synced
        deleteCloudinaryImages(removedUrls).catch((err) =>
          console.error('Failed to cleanup removed Cloudinary images:', err)
        );
      }
    }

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
