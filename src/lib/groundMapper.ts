export function mapDbGroundToClient(g: any) {
  return {
    id: g.id,
    ownerId: g.ownerId,
    ownerName: g.owner?.name || 'Turf Owner',
    ownerPhone: g.owner?.phone || g.phone,
    name: g.name,
    description: g.description,
    phone: g.phone,
    addressLine: g.addressLine,
    area: g.area,
    city: g.city,
    state: g.state,
    pincode: g.pincode,
    lat: g.lat,
    lng: g.lng,
    amenities: Array.isArray(g.amenities) ? g.amenities : [],
    status: g.status,
    avgRating: g.avgRating,
    totalReviews: g.totalReviews,
    images: Array.isArray(g.images) ? g.images : [],
    createdAt: g.createdAt?.toISOString?.() || new Date().toISOString(),
    boxes: (g.boxes || []).map((b: any) => ({
      id: b.id,
      groundId: b.groundId,
      name: b.name,
      type: b.type,
      widthFt: b.widthFt,
      heightFt: b.heightFt,
      maxPlayers: b.maxPlayers,
      basePrice: b.basePrice,
      slotMinutes: b.slotMinutes,
      images: Array.isArray(b.images) ? b.images : [],
      isActive: b.isActive,
      schedules: Array.isArray(b.schedules) ? b.schedules : [],
    })),
    paymentSettings: g.owner?.paymentSettings
      ? {
          upiId: g.owner.paymentSettings.upiId || '',
          upiName: g.owner.paymentSettings.upiName || g.owner.name || g.name,
          qrImageUrl: g.owner.paymentSettings.qrImageUrl || '',
          advanceEnabled: g.owner.paymentSettings.advanceEnabled ?? true,
          advanceType: g.owner.paymentSettings.advanceType || 'PERCENT',
          advanceValue: g.owner.paymentSettings.advanceValue ?? 30,
          refundTiers: Array.isArray(g.owner.paymentSettings.refundTiers)
            ? g.owner.paymentSettings.refundTiers
            : [
                { hoursBefore: 12, refundPercent: 30 },
                { hoursBefore: 3, refundPercent: 20 },
                { hoursBefore: 0, refundPercent: 0 },
              ],
        }
      : {
          upiId: '',
          upiName: g.name,
          qrImageUrl: '',
          advanceEnabled: true,
          advanceType: 'PERCENT',
          advanceValue: 30,
          refundTiers: [
            { hoursBefore: 12, refundPercent: 30 },
            { hoursBefore: 3, refundPercent: 20 },
            { hoursBefore: 0, refundPercent: 0 },
          ],
        },
  };
}
