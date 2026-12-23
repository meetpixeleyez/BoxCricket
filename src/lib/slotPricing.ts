import { Box, Ground } from '@/types';

const toMinutes = (time24: string): number => {
  const [hStr, mStr] = time24.split(':');
  return ((parseInt(hStr, 10) || 0) % 24) * 60 + (parseInt(mStr, 10) || 0);
};

const isTimeInRange = (slotMin: number, startTime?: string, endTime?: string): boolean => {
  if (!startTime || !endTime) return false;
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  if (start === end) return true; // 24h range (e.g. 00:00 to 00:00)
  if (end > start) {
    return slotMin >= start && slotMin < end;
  }
  // Crosses midnight (e.g. 18:00 to 00:00 or 02:00)
  return slotMin >= start || slotMin < end;
};

export interface SlotPricingResult {
  price: number;
  rateType: 'DAY' | 'NIGHT' | 'WEEKEND' | 'BASE';
}

/**
 * Resolves the hourly price for a specific box, day-of-week, and slot start time
 * using the owner-configured Day, Night, and Weekend timings & rates.
 */
export const getSlotPriceForBox = (
  box: Box | undefined,
  dayOfWeek: number,
  slotStart24: string
): SlotPricingResult => {
  if (!box) return { price: 0, rateType: 'BASE' };

  const schedule =
    box.schedules?.find((s) => s.dayOfWeek === dayOfWeek) ||
    box.schedules?.[0];

  if (!schedule) {
    return { price: box.basePrice || 0, rateType: 'BASE' };
  }

  const slotMin = toMinutes(slotStart24);
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  if (
    isWeekend &&
    typeof schedule.weekendRate === 'number' &&
    schedule.weekendRate > 0 &&
    isTimeInRange(
      slotMin,
      schedule.weekendStartTime || schedule.openTime || '06:00',
      schedule.weekendEndTime || schedule.closeTime || '02:00'
    )
  ) {
    return { price: schedule.weekendRate, rateType: 'WEEKEND' };
  }

  if (
    typeof schedule.nightRate === 'number' &&
    schedule.nightRate > 0 &&
    isTimeInRange(
      slotMin,
      schedule.nightStartTime || '18:00',
      schedule.nightEndTime || '00:00'
    )
  ) {
    return { price: schedule.nightRate, rateType: 'NIGHT' };
  }

  if (
    typeof schedule.dayRate === 'number' &&
    schedule.dayRate > 0 &&
    isTimeInRange(
      slotMin,
      schedule.dayStartTime || '06:00',
      schedule.dayEndTime || '18:00'
    )
  ) {
    return { price: schedule.dayRate, rateType: 'DAY' };
  }

  return {
    price: schedule.pricePerHour || box.basePrice || 0,
    rateType: 'BASE',
  };
};

/**
 * Returns the active hourly price for a box at the given date/time (defaults to now).
 */
export const getCurrentBoxPrice = (box: Box | undefined, now: Date = new Date()): number => {
  if (!box) return 0;
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return getSlotPriceForBox(box, now.getDay(), `${hh}:${mm}`).price;
};

/**
 * Returns the lowest active hourly price and its active rateType across all boxes in a ground at the given date/time.
 */
export const getGroundCurrentMinPricing = (
  ground: Ground | undefined,
  now: Date = new Date()
): SlotPricingResult => {
  const activeBoxes = (ground?.boxes || []).filter((b) => b.isActive !== false);
  if (activeBoxes.length === 0) return { price: 0, rateType: 'BASE' };
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const time24 = `${hh}:${mm}`;
  const dayOfWeek = now.getDay();

  return activeBoxes.reduce<SlotPricingResult>(
    (best, box) => {
      const res = getSlotPriceForBox(box, dayOfWeek, time24);
      if (best.price === 0 || (res.price > 0 && res.price < best.price)) {
        return res;
      }
      return best;
    },
    { price: 0, rateType: 'BASE' }
  );
};

/**
 * Returns the lowest active hourly price across all boxes in a ground at the given date/time.
 */
export const getGroundCurrentMinPrice = (ground: Ground | undefined, now: Date = new Date()): number => {
  return getGroundCurrentMinPricing(ground, now).price;
};
