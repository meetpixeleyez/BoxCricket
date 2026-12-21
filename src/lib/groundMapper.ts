export function mapDbGroundToClient(g: any) {
  const hasLoadedReviews = Array.isArray(g.reviews);
  const totalReviews = hasLoadedReviews ? g.reviews.length : (g.totalReviews || 0);
  const avgRating =
    hasLoadedReviews && totalReviews > 0
      ? Number(
          (
            g.reviews.reduce((sum: number, r: { rating: number }) => sum + (Number(r.rating) || 0), 0) /
            totalReviews
          ).toFixed(1)
        )
      : totalReviews > 0
      ? g.avgRating
      : 0;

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
    mapUrl: g.mapUrl || undefined,
    amenities: Array.isArray(g.amenities) ? g.amenities : [],
    avgRating,
    totalReviews,
    images: Array.isArray(g.images) ? g.images : [],
    createdAt: g.createdAt?.toISOString?.() || new Date().toISOString(),
    boxes: (g.boxes || [])
      .filter((b: any) => b.isActive !== false)
      .map((b: any) => ({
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
          advanceValue: g.owner.paymentSettings.advanceValue ?? 0,
          refundTiers: Array.isArray(g.owner.paymentSettings.refundTiers)
            ? g.owner.paymentSettings.refundTiers
            : [],
        }
      : {
          upiId: '',
          upiName: g.name,
          qrImageUrl: '',
          advanceEnabled: false,
          advanceType: 'PERCENT',
          advanceValue: 0,
          refundTiers: [],
        },
  };
}
