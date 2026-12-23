"use client";

import React, { useState, useMemo, useEffect } from 'react';
import { 
  Clock, 
  Lock, 
  Unlock, 
  Phone, 
  MessageSquare, 
  Plus, 
} from 'lucide-react';
import { Ground, Box, Booking } from '@/types';
import { getSlotPriceForBox, getCurrentBoxPrice } from '@/lib/slotPricing';
import { useApp } from '@/context/AppContext';
import { formatTime12h, bookingOverlapsRange, timeRangesOverlap, getTodayDateString } from '@/lib/dateUtils';

interface OwnerSlotManagerViewProps {
  ground: Ground;
  onOpenBookingModalWithSlot: (box: Box, date: string, startTime: string, endTime: string, mode: 'BOOKING' | 'LOCK') => void;
}

export const OwnerSlotManagerView: React.FC<OwnerSlotManagerViewProps> = ({
  ground,
  onOpenBookingModalWithSlot
}) => {
  const { bookings, offlineBlocks, markBalancePaid, verifyAdvancePayment, unlockSlot } = useApp();
  const [collectingSlotBookingId, setCollectingSlotBookingId] = useState<string | null>(null);
  const [receivedConfirmBooking, setReceivedConfirmBooking] = useState<Booking | null>(null);
  const [notReceivedConfirmBooking, setNotReceivedConfirmBooking] = useState<Booking | null>(null);
  const [unlockConfirmBlock, setUnlockConfirmBlock] = useState<(typeof offlineBlocks)[number] | null>(null);

  // Live timer tick for real-time status updates every 30 seconds
  const [currentMinuteTick, setCurrentMinuteTick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setCurrentMinuteTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Date selection (7-day Weekly Policy matching player side)
  const dateOptions = useMemo(() => {
    const list = [];
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    
    for (let i = 0; i < 7; i++) {
      const dateStr = getTodayDateString(i);
      const d = new Date(`${dateStr}T00:00:00`);

      list.push({
        dateStr,
        label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : days[d.getDay()],
        dayNumber: d.getDate(),
        month: months[d.getMonth()]
      });
    }
    return list;
  }, []);

  const [selectedDate, setSelectedDate] = useState<string>(dateOptions[0].dateStr);

  // Active Box selection (prefer active boxes, fallback to all boxes)
  const activeBoxes = useMemo(() => {
    const enabled = ground.boxes.filter(b => b.isActive !== false);
    return enabled.length > 0 ? enabled : ground.boxes;
  }, [ground.boxes]);
  const [activeBoxId, setActiveBoxId] = useState<string>(activeBoxes[0]?.id || '');
  const activeBox = activeBoxes.find(b => b.id === activeBoxId) || activeBoxes[0];

  // Mouse wheel horizontal scroll handler for PC users
  const handleWheelScroll = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY !== 0) {
      e.currentTarget.scrollLeft += e.deltaY;
    }
  };

  // Dynamic slot generation based on owner's configured operating hours (openTime, closeTime) and interval (slotMinutes)
  const timeSlots = useMemo(() => {
    // Determine schedule for selected date's day-of-week
    const selectedD = new Date(`${selectedDate}T00:00:00`);
    const dayOfWeek = selectedD.getDay(); // 0 = Sun, 1 = Mon ...
    const schedule = activeBox?.schedules?.find(s => s.dayOfWeek === dayOfWeek) || activeBox?.schedules?.[0];

    const openTimeStr = schedule?.openTime || '06:00';
    const closeTimeStr = schedule?.closeTime || '02:00';
    const intervalMinutes = activeBox?.slotMinutes || 60; // 60, 90, 120 mins
    const basePrice = schedule?.pricePerHour || activeBox?.basePrice || 0;

    // Parse open & close minutes
    const [oh, om] = openTimeStr.split(':').map(Number);
    const [ch, cm] = closeTimeStr.split(':').map(Number);

    let startTotal = (oh || 0) * 60 + (om || 0);
    let endTotal = (ch || 0) * 60 + (cm || 0);

    // Treat 00:00 - 23:59 ("24 Hours Open") as full 24h (1440 mins) so 11 PM - 12 AM slot is included
    if (openTimeStr === '00:00' && closeTimeStr === '23:59') {
      endTotal = 24 * 60;
    } else if (endTotal <= startTotal) {
      // If closeTime <= openTime, it rolls over into next morning (e.g., 06:00 to 02:00 AM next day)
      endTotal += 24 * 60;
    }

    const generated: Array<{
      id: string;
      startTime: string;
      endTime: string;
      price: number;
      label: string;
    }> = [];

    let current = startTotal;
    while (current + intervalMinutes <= endTotal) {
      const slotStart = current;
      const slotEnd = current + intervalMinutes;

      const formatTime24 = (min: number) => {
        const totalHours = Math.floor(min / 60) % 24;
        const minutes = min % 60;
        return `${String(totalHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
      };

      const start24 = formatTime24(slotStart);
      const end24 = formatTime24(slotEnd);

      const label = `${formatTime12h(start24)} - ${formatTime12h(end24)}`;
      const slotId = `slot_${start24.replace(':', '')}_${end24.replace(':', '')}`;

      const { price: slotPrice } = getSlotPriceForBox(activeBox, dayOfWeek, start24);

      generated.push({
        id: slotId,
        startTime: start24,
        endTime: end24,
        price: slotPrice || basePrice,
        label
      });

      current += intervalMinutes;
    }

    return generated;
  }, [activeBox, selectedDate]);

  // Compute live status for each slot based on live clock and bookings
  const slotGrid = useMemo(() => {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const todayStr = getTodayDateString();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    return timeSlots.map((slot) => {
      // Calculate minutes (handle any overnight slot after openTime rollover, e.g. 00:30, 01:30, 02:30)
      const [sh, sm] = slot.startTime.split(':').map(Number);
      const [eh, em] = slot.endTime.split(':').map(Number);
      const selectedD = new Date(`${selectedDate}T00:00:00`);
      const daySchedule = activeBox?.schedules?.find(s => s.dayOfWeek === selectedD.getDay()) || activeBox?.schedules?.[0];
      const [oh] = (daySchedule?.openTime || '06:00').split(':').map(Number);
      const openHour = oh || 0;

      let startMin = (sh || 0) * 60 + (sm || 0);
      let endMin = (eh || 0) * 60 + (em || 0);
      if (openHour > 0 && (sh || 0) < openHour) {
        startMin += 24 * 60;
      }
      if (endMin <= startMin || (openHour > 0 && (eh || 0) < openHour)) {
        endMin += 24 * 60;
      }

      const isDatePast = selectedDate < todayStr;
      const isDateToday = selectedDate === todayStr;
      const isTimeFinished = isDatePast || (isDateToday && currentMinutes >= endMin);
      const isStartTimePassed = isDatePast || (isDateToday && currentMinutes >= startMin);
      const isLivePlaying = isDateToday && currentMinutes >= startMin && currentMinutes < endMin;

      // Check existing booking (strictly match activeBox so Box 1 bookings don't bleed into Box 2)
      const activeBooking = bookings.find(b =>
        (b.boxId === activeBox?.id || (!b.boxId && b.groundId === ground.id)) &&
        b.date === selectedDate &&
        b.status !== 'CANCELLED' &&
        b.status !== 'NO_SHOW' &&
        (b.status !== 'HELD' || !b.holdExpiresAt || new Date(b.holdExpiresAt).getTime() > currentMinuteTick) &&
        bookingOverlapsRange(b, slot.startTime, slot.endTime)
      );

      if (activeBooking?.status === 'HELD') {
        if (isStartTimePassed) {
          return {
            ...slot,
            state: 'PAST_ENDED',
            isPast: true
          };
        }
        return {
          ...slot,
          state: 'IN_CHECKOUT',
          booking: activeBooking
        };
      }

      const foundBooking = activeBooking;

      if (foundBooking) {
        if (isTimeFinished) {
          return {
            ...slot,
            state: 'COMPLETED_MATCH',
            booking: foundBooking,
            isPast: true
          };
        }
        if (isLivePlaying) {
          return {
            ...slot,
            state: 'LIVE_PLAYING',
            booking: foundBooking,
            isLive: true
          };
        }
        return {
          ...slot,
          state: foundBooking.bookingSource === 'OFFLINE' ? 'OFFLINE_BOOKED' : 'ONLINE_BOOKED',
          booking: foundBooking,
          isUpcoming: true
        };
      }

      // Check offline block / maintenance (strictly match activeBox, midnight-safe)
      const foundBlock = offlineBlocks.find(ob =>
        (ob.boxId === activeBox?.id || (!ob.boxId && ob.groundId === ground.id)) &&
        ob.date === selectedDate &&
        timeRangesOverlap(slot.startTime, slot.endTime, ob.startTime, ob.endTime)
      );

      if (foundBlock) {
        if (isStartTimePassed) {
          return {
            ...slot,
            state: 'PAST_ENDED',
            isPast: true
          };
        }
        return {
          ...slot,
          state: 'LOCKED',
          block: foundBlock
        };
      }

      // If start time has already passed today (unbooked), match player-side PASSED behavior
      if (isStartTimePassed) {
        return {
          ...slot,
          state: 'PAST_ENDED',
          isPast: true
        };
      }

      return {
        ...slot,
        state: 'AVAILABLE'
      };
    });
  }, [timeSlots, bookings, offlineBlocks, activeBox?.id, ground.id, selectedDate, currentMinuteTick]);

  // Status filter state (Clean 5 non-redundant filters)
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'BOOKED' | 'LOCKED' | 'PAST'>('ALL');

  // Compute live counts (Booked counts include both upcoming bookings and live matches)
  const counts = useMemo(() => {
    let available = 0;
    let booked = 0;
    let locked = 0;
    let past = 0;

    slotGrid.forEach((s) => {
      if (s.state === 'AVAILABLE') available++;
      else if (s.state === 'ONLINE_BOOKED' || s.state === 'OFFLINE_BOOKED' || s.state === 'LIVE_PLAYING' || s.state === 'IN_CHECKOUT') booked++;
      else if (s.state === 'LOCKED') locked++;
      else if (s.state === 'PAST_ENDED' || s.state === 'COMPLETED_MATCH') past++;
    });

    return { all: slotGrid.length, available, booked, locked, past };
  }, [slotGrid]);

  // Filter slots to display
  const displayedSlots = useMemo(() => {
    if (statusFilter === 'ALL') return slotGrid;
    if (statusFilter === 'AVAILABLE') return slotGrid.filter(s => s.state === 'AVAILABLE');
    if (statusFilter === 'BOOKED') return slotGrid.filter(s => s.state === 'ONLINE_BOOKED' || s.state === 'OFFLINE_BOOKED' || s.state === 'LIVE_PLAYING' || s.state === 'IN_CHECKOUT');
    if (statusFilter === 'LOCKED') return slotGrid.filter(s => s.state === 'LOCKED');
    if (statusFilter === 'PAST') return slotGrid.filter(s => s.state === 'PAST_ENDED' || s.state === 'COMPLETED_MATCH');
    return slotGrid;
  }, [slotGrid, statusFilter]);

  return (
    <div className="space-y-4 animate-in fade-in">
      
      {/* Top Description & Court Selector */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-black text-slate-900">Interactive Slot Manager</h3>
            <p className="text-[11px] text-slate-500">
              Manage slots, lock for maintenance, or book walk-ins.
            </p>
          </div>
        </div>

        {/* Court / Box Selector Tabs */}
        <div 
          onWheel={handleWheelScroll}
          className="flex space-x-2 overflow-x-auto pb-0.5 no-scrollbar"
        >
          {activeBoxes.map((b) => (
            <button
              key={b.id}
              onClick={() => setActiveBoxId(b.id)}
              className={`py-2 px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all flex items-center space-x-1.5 ${
                activeBox?.id === b.id
                  ? 'bg-[#065f46] text-white shadow-md shadow-emerald-900/20'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span>{b.name}</span>
              <span className={`text-[10px] opacity-80 font-normal`}>
                (₹{getCurrentBoxPrice(b)}/hr)
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Date Picker Strip with Touch Swipe & Mouse Wheel Horizontal Scroll */}
      <div 
        onWheel={handleWheelScroll}
        className="flex space-x-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar scroll-smooth w-full cursor-grab active:cursor-grabbing"
      >
        {dateOptions.map((opt) => {
          const isSelected = selectedDate === opt.dateStr;
          return (
            <button
              key={opt.dateStr}
              onClick={() => setSelectedDate(opt.dateStr)}
              className={`flex-shrink-0 flex flex-col items-center py-2.5 px-3.5 rounded-2xl border transition-all ${
                isSelected
                  ? 'bg-[#ff6813] text-white border-[#ff6813] shadow-md shadow-orange-500/20 scale-[1.02]'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              <span className={`text-[10px] font-bold uppercase tracking-wider ${isSelected ? 'text-orange-100' : 'text-slate-400'}`}>
                {opt.label}
              </span>
              <span className="text-sm font-black my-0.5">
                {opt.dayNumber}
              </span>
              <span className={`text-[9px] font-semibold ${isSelected ? 'text-orange-100' : 'text-slate-400'}`}>
                {opt.month}
              </span>
            </button>
          );
        })}
      </div>

      {/* Interactive Status Filter Pills Bar (No redundant duplicate, with Mouse Wheel Scroll) */}
      <div 
        onWheel={handleWheelScroll}
        className="flex items-center space-x-1.5 overflow-x-auto no-scrollbar py-0.5"
      >
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all flex items-center space-x-1.5 ${
            statusFilter === 'ALL'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span>All Slots</span>
          <span className="text-[10px] opacity-75">({counts.all})</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('AVAILABLE')}
          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all flex items-center space-x-1.5 ${
            statusFilter === 'AVAILABLE'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>Available</span>
          <span className="text-[10px]">({counts.available})</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('BOOKED')}
          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all flex items-center space-x-1.5 ${
            statusFilter === 'BOOKED'
              ? 'bg-blue-700 text-white shadow-sm'
              : 'bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-blue-500" />
          <span>Booked</span>
          <span className="text-[10px]">({counts.booked})</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('LOCKED')}
          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all flex items-center space-x-1.5 ${
            statusFilter === 'LOCKED'
              ? 'bg-amber-700 text-white shadow-sm'
              : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-amber-500" />
          <span>Locked</span>
          <span className="text-[10px]">({counts.locked})</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('PAST')}
          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all flex items-center space-x-1.5 ${
            statusFilter === 'PAST'
              ? 'bg-slate-700 text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-slate-400" />
          <span>Past Ended</span>
          <span className="text-[10px]">({counts.past})</span>
        </button>
      </div>

      {/* Slots List */}
      <div className="space-y-2.5">
        {displayedSlots.length === 0 && (
          <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
            <Clock className="w-8 h-8 text-slate-300 mx-auto" />
            <h4 className="text-xs font-bold text-slate-700">No slots matching &ldquo;{statusFilter}&rdquo;</h4>
            <p className="text-[11px] text-slate-400">Change filter or select another date.</p>
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className="mt-2 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold"
            >
              Show All Slots ({counts.all})
            </button>
          </div>
        )}

        {displayedSlots.map((slot) => {
          const isAvailable = slot.state === 'AVAILABLE';
          const isOnline = slot.state === 'ONLINE_BOOKED';
          const isOffline = slot.state === 'OFFLINE_BOOKED';
          const isInCheckout = slot.state === 'IN_CHECKOUT';
          const isLocked = slot.state === 'LOCKED';
          const isLive = slot.state === 'LIVE_PLAYING';
          const isCompletedMatch = slot.state === 'COMPLETED_MATCH';
          const isPastEnded = slot.state === 'PAST_ENDED';

          const booking = (slot as any).booking as Booking | undefined;
          const block = (slot as any).block;

          return (
            <div
              key={slot.id}
              className={`p-3.5 rounded-2xl border transition-all ${
                isAvailable
                  ? 'bg-white border-slate-200 hover:border-emerald-400 shadow-sm'
                  : isLive
                  ? 'bg-rose-50/70 border-rose-300 shadow-sm'
                  : isOnline
                  ? 'bg-blue-50/50 border-blue-200 shadow-sm'
                  : isOffline
                  ? 'bg-amber-50/60 border-amber-200 shadow-sm'
                  : isInCheckout
                  ? 'bg-indigo-50/60 border-indigo-200 shadow-sm'
                  : isCompletedMatch
                  ? 'bg-slate-50 border-slate-200 opacity-90'
                  : isPastEnded
                  ? 'bg-slate-100 border-slate-200 opacity-70'
                  : 'bg-slate-100 border-slate-300'
              }`}
            >
              {/* Slot Header Row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${
                    isAvailable ? 'bg-emerald-500 ring-2 ring-emerald-200' :
                    isLive ? 'bg-rose-500 ring-2 ring-rose-200 animate-pulse' :
                    isOnline ? 'bg-blue-600 ring-2 ring-blue-200' :
                    isOffline ? 'bg-amber-600 ring-2 ring-amber-200' :
                    isInCheckout ? 'bg-indigo-500 ring-2 ring-indigo-200 animate-pulse' :
                    isCompletedMatch ? 'bg-emerald-600 ring-1 ring-emerald-200' :
                    'bg-slate-400'
                  }`} />
                  
                  <span className="text-xs font-black text-slate-900">
                    {slot.label}
                  </span>
                </div>

                <div className="flex items-center space-x-2">
                  <span className="text-xs font-extrabold text-slate-700">
                    ₹{slot.price}
                  </span>

                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isAvailable ? 'bg-emerald-100 text-emerald-800' :
                    isLive ? 'bg-rose-100 text-rose-800 font-extrabold' :
                    isOnline ? 'bg-blue-100 text-blue-800' :
                    isOffline ? 'bg-amber-100 text-amber-800' :
                    isInCheckout ? 'bg-indigo-100 text-indigo-800 font-bold' :
                    isCompletedMatch ? 'bg-emerald-100 text-emerald-800 font-bold' :
                    isPastEnded ? 'bg-slate-200 text-slate-600' :
                    'bg-slate-200 text-slate-700'
                  }`}>
                    {isAvailable ? 'Available' :
                     isLive ? '🏏 Match Ongoing' :
                     isOnline ? 'Online Booked' :
                     isOffline ? 'Offline Booked' :
                     isInCheckout ? '⏳ In Checkout' :
                     isCompletedMatch ? '✓ Match Finished' :
                     isPastEnded ? '⏱️ Time Ended' :
                     'Locked'}
                  </span>
                </div>
              </div>

              {/* Detail Content for ACTIVE BOOKED or LIVE slots */}
              {(isOnline || isOffline || isLive || isCompletedMatch) && booking && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/70 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <span className="font-extrabold text-slate-800">{booking.playerName}</span>
                      <span className="text-slate-500 text-[11px] block">
                        {booking.playerPhone?.startsWith('+') ? booking.playerPhone : `+91 ${booking.playerPhone}`}
                      </span>
                    </div>

                    {/* Direct Contact Buttons */}
                    <div className="flex items-center space-x-1.5">
                      <a
                        href={`tel:${booking.playerPhone}`}
                        className="p-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700"
                        title="Call Customer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href={`https://wa.me/91${(booking.playerPhone || '').replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(`Hi ${booking.playerName}, regarding your match at ${ground.name} on ${selectedDate} (${slot.label}):`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800"
                        title="WhatsApp Customer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* UTR Verification Prompt if Online Advance Unverified */}
                  {booking.bookingSource !== 'OFFLINE' && booking.advanceAmount > 0 && !booking.advanceVerified && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-amber-950">
                          Advance UPI Check: ₹{booking.advanceAmount}
                        </span>
                        {booking.utr && (
                          <span className="font-mono text-[10px] bg-white/80 px-1.5 py-0.5 rounded border border-amber-200 text-amber-900">
                            UTR: {booking.utr}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-end space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setReceivedConfirmBooking(booking)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10.5px]"
                        >
                          ✓ Advance Received
                        </button>
                        <button
                          type="button"
                          onClick={() => setNotReceivedConfirmBooking(booking)}
                          className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[10.5px]"
                        >
                          ✕ Not Received
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Payment Info & Quick Collect */}
                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <div className="flex items-center space-x-2">
                      <span className="text-emerald-700 font-bold">
                        Advance: ₹{booking.advanceAmount}
                      </span>
                      {booking.balanceAmount > 0 ? (
                        <span className="text-[#ff6813] font-bold">
                          • Balance Due: ₹{booking.balanceAmount}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-bold">
                          • Fully Paid
                        </span>
                      )}
                    </div>

                    {booking.balanceAmount > 0 && (booking.bookingSource === 'OFFLINE' || booking.advanceAmount <= 0 || booking.advanceVerified) && (
                      collectingSlotBookingId === booking.id ? (
                        <div className="flex items-center space-x-1">
                          <button
                            type="button"
                            onClick={() => {
                              markBalancePaid(booking.id, 'CASH');
                              setCollectingSlotBookingId(null);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-emerald-700 text-white font-bold text-[10px]"
                          >
                            💵 Cash
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              markBalancePaid(booking.id, 'UPI');
                              setCollectingSlotBookingId(null);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-blue-700 text-white font-bold text-[10px]"
                          >
                            📱 UPI
                          </button>
                          <button
                            type="button"
                            onClick={() => setCollectingSlotBookingId(null)}
                            className="px-1.5 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-bold text-[10px]"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCollectingSlotBookingId(booking.id)}
                          className="px-2.5 py-0.5 rounded-lg bg-orange-100 hover:bg-orange-200 text-orange-900 font-bold text-[10px]"
                        >
                          Collect Balance ₹{booking.balanceAmount}
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Detail for IN_CHECKOUT (5-min online hold) */}
              {isInCheckout && (
                <div className="mt-2 pt-2 border-t border-indigo-200/70 text-[11px] text-indigo-800 font-medium">
                  An online player is currently completing checkout. Auto-releases in 5 mins if unpaid.
                </div>
              )}

              {/* Detail for LOCKED slots (Manual maintenance) */}
              {isLocked && block && (
                <div className="mt-2.5 pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-1.5 text-slate-600">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[11px] font-medium">{block.reason || 'Maintenance'}</span>
                  </div>

                  {/* Manual Unlock Override Button */}
                  <button
                    onClick={() => setUnlockConfirmBlock(block)}
                    className="px-2.5 py-1 rounded-xl bg-white border border-slate-300 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 font-bold text-[11px] flex items-center space-x-1"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Unlock Early</span>
                  </button>
                </div>
              )}

              {/* Past ended slot notice */}
              {isPastEnded && (
                <div className="mt-1.5 pt-1.5 border-t border-slate-200/50 text-[10px] text-slate-400 flex items-center justify-between">
                  <span>Slot timing has finished for today.</span>
                  <span className="text-emerald-600 font-bold">Available tomorrow</span>
                </div>
              )}

              {/* Actions for AVAILABLE slots */}
              {isAvailable && (
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-end space-x-2">
                  <button
                    onClick={() => onOpenBookingModalWithSlot(activeBox, selectedDate, slot.startTime, slot.endTime, 'LOCK')}
                    className="py-1.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center space-x-1 transition-colors"
                  >
                    <Lock className="w-3 h-3" />
                    <span>Lock Slot</span>
                  </button>

                  <button
                    onClick={() => onOpenBookingModalWithSlot(activeBox, selectedDate, slot.startTime, slot.endTime, 'BOOKING')}
                    className="py-1.5 px-3 rounded-xl bg-[#065f46] hover:bg-emerald-800 text-white text-xs font-bold flex items-center space-x-1 shadow-sm transition-transform active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Book Offline</span>
                  </button>
                </div>
              )}

            </div>
          );
        })}
      </div>

      {/* Confirm Advance Received Modal */}
      {receivedConfirmBooking && (
        <div className="fixed inset-0 z-[135] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <h4 className="text-sm font-black text-emerald-800">Confirm UPI Payment Received?</h4>
            <p className="text-xs text-slate-600">
              Please confirm you have received <strong className="text-emerald-700">₹{receivedConfirmBooking.advanceAmount}</strong> from{' '}
              <strong>{receivedConfirmBooking.playerName}</strong>
              {receivedConfirmBooking.utr ? ` (UTR: ${receivedConfirmBooking.utr})` : ''} in your bank/UPI app.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReceivedConfirmBooking(null)}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  verifyAdvancePayment(receivedConfirmBooking.id, true);
                  setReceivedConfirmBooking(null);
                }}
                className="py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs"
              >
                Yes, Received
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Advance Not Received Modal */}
      {notReceivedConfirmBooking && (
        <div className="fixed inset-0 z-[135] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <h4 className="text-sm font-black text-rose-700">Payment Not Received?</h4>
            <p className="text-xs text-slate-600">
              Are you sure ₹{notReceivedConfirmBooking.advanceAmount} UPI from{' '}
              <strong>{notReceivedConfirmBooking.playerName}</strong>
              {notReceivedConfirmBooking.utr ? ` (UTR: ${notReceivedConfirmBooking.utr})` : ''} was{' '}
              <strong>NOT received</strong> in your bank? This will immediately{' '}
              <strong className="text-rose-700">cancel the booking</strong> and release the slot.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNotReceivedConfirmBooking(null)}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={() => {
                  verifyAdvancePayment(notReceivedConfirmBooking.id, false);
                  setNotReceivedConfirmBooking(null);
                }}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs"
              >
                Yes, Cancel Booking
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Unlock Maintenance Slot Modal */}
      {unlockConfirmBlock && (
        <div className="fixed inset-0 z-[135] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <h4 className="text-sm font-black text-slate-900">Unlock Slot Early?</h4>
            <p className="text-xs text-slate-600">
              Unlocking <strong>{formatTime12h(unlockConfirmBlock.startTime)} - {formatTime12h(unlockConfirmBlock.endTime)}</strong>{' '}
              ({unlockConfirmBlock.reason || 'Maintenance'}) will make it immediately available for online and walk-in bookings.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUnlockConfirmBlock(null)}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Keep Locked
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockSlot(unlockConfirmBlock.id);
                  setUnlockConfirmBlock(null);
                }}
                className="py-2.5 rounded-xl bg-[#065f46] hover:bg-emerald-800 text-white font-bold text-xs"
              >
                Yes, Unlock Slot
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
