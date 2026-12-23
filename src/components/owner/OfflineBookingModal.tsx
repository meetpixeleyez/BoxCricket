"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Calendar, 
  User, 
  Phone, 
  Lock, 
  CheckCircle2, 
  AlertCircle,
  Send
} from 'lucide-react';
import { Ground, Box } from '@/types';
import { getSlotPriceForBox, getCurrentBoxPrice } from '@/lib/slotPricing';
import { useApp } from '@/context/AppContext';
import { formatTime12h, formatDateDisplay, getTodayDateString, bookingOverlapsRange, timeRangesOverlap } from '@/lib/dateUtils';

interface OfflineBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  ground: Ground;
  selectedBox?: Box;
  selectedDate?: string; // YYYY-MM-DD
  selectedStartTime?: string; // "20:00"
  selectedEndTime?: string; // "21:00"
  defaultMode?: 'BOOKING' | 'LOCK';
}

export const OfflineBookingModal: React.FC<OfflineBookingModalProps> = ({
  isOpen,
  onClose,
  ground,
  selectedBox,
  selectedDate,
  selectedStartTime,
  selectedEndTime,
  defaultMode = 'BOOKING'
}) => {
  const { createOfflineBooking, lockSlotForMaintenance, bookings, offlineBlocks, refreshBookings } = useApp();
  const todayStr = getTodayDateString();
  const maxDateStr = getTodayDateString(6); // 7-day weekly policy (Today + 6 days)

  const [mode, setMode] = useState<'BOOKING' | 'LOCK'>(defaultMode);
  
  // Box selection (prefer active boxes, fallback to all boxes)
  const activeBoxes = useMemo(() => {
    const enabled = ground.boxes.filter(b => b.isActive !== false);
    return enabled.length > 0 ? enabled : ground.boxes;
  }, [ground.boxes]);
  const [activeBoxId, setActiveBoxId] = useState<string>(selectedBox?.id || activeBoxes[0]?.id || '');
  const activeBox = activeBoxes.find(b => b.id === activeBoxId) || activeBoxes[0] || selectedBox;

  const computeAdvanceForPrice = (price: number) => {
    const ps = ground.paymentSettings;
    if (ps?.advanceEnabled === false) return 0;
    if (ps?.advanceType === 'FIXED') return Math.min(price, ps.advanceValue || 0);
    const pct = ps?.advanceValue ?? 0;
    return Math.round((price * pct) / 100);
  };

  // Date and Time (supports multi-slot selection)
  const [date, setDate] = useState<string>(selectedDate || todayStr);
  const [selectedSlotKeys, setSelectedSlotKeys] = useState<string[]>(
    selectedStartTime && selectedEndTime ? [`${selectedStartTime}|${selectedEndTime}`] : []
  );

  // Customer Details (for BOOKING mode)
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const initialPrice = getCurrentBoxPrice(activeBox);
  const [totalAmount, setTotalAmount] = useState<number>(initialPrice);
  const [advanceAmount, setAdvanceAmount] = useState<number>(computeAdvanceForPrice(initialPrice));
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI'>('CASH');
  const [walkinPayType, setWalkinPayType] = useState<'FULL' | 'ADVANCE'>('ADVANCE');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Lock details (for LOCK mode)
  const [lockReason, setLockReason] = useState('Turf Maintenance & Net Repair');

  // Status & Feedback
  const [errorMsg, setErrorMsg] = useState('');
  const [successInfo, setSuccessInfo] = useState<{
    id: string;
    customerName: string;
    customerPhone: string;
    boxName: string;
    time: string;
    total: number;
    advance: number;
    balance: number;
  } | null>(null);

  // Generate upcoming available slots for activeBox + date
  const availableSlots = useMemo(() => {
    if (!activeBox || !date) return [];
    const selectedD = new Date(`${date}T00:00:00`);
    const dayOfWeek = selectedD.getDay();
    const schedule = activeBox.schedules?.find(s => s.dayOfWeek === dayOfWeek) || activeBox.schedules?.[0];

    const openTimeStr = schedule?.openTime || '06:00';
    const closeTimeStr = schedule?.closeTime || '02:00';
    const intervalMinutes = activeBox.slotMinutes || 60;
    const basePrice = schedule?.pricePerHour || activeBox.basePrice || 0;

    const [oh, om] = openTimeStr.split(':').map(Number);
    const [ch, cm] = closeTimeStr.split(':').map(Number);
    const startTotal = (oh || 0) * 60 + (om || 0);
    let endTotal = (ch || 0) * 60 + (cm || 0);
    if (openTimeStr === '00:00' && closeTimeStr === '23:59') {
      endTotal = 24 * 60;
    } else if (endTotal <= startTotal) {
      endTotal += 24 * 60;
    }

    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const isPastDate = date < todayStr;
    const isToday = date === todayStr;
    if (isPastDate) return [];

    const formatTime24 = (min: number) => {
      const h = Math.floor(min / 60) % 24;
      const m = min % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };

    const list: Array<{ startTime: string; endTime: string; price: number; label: string }> = [];
    let cur = startTotal;
    while (cur + intervalMinutes <= endTotal) {
      const s24 = formatTime24(cur);
      const e24 = formatTime24(cur + intervalMinutes);

      // Skip past slots for today
      if (!(isToday && cur <= currentMinutes)) {
        const nowMs = Date.now();
        const isBooked = bookings.some(b =>
          (b.boxId === activeBox.id || (!b.boxId && b.groundId === ground.id)) &&
          b.date === date &&
          b.status !== 'CANCELLED' &&
          b.status !== 'NO_SHOW' &&
          (b.status !== 'HELD' || !b.holdExpiresAt || new Date(b.holdExpiresAt).getTime() > nowMs) &&
          bookingOverlapsRange(b, s24, e24)
        );
        const isBlocked = offlineBlocks.some(ob =>
          (ob.boxId === activeBox.id || (!ob.boxId && ob.groundId === ground.id)) &&
          ob.date === date &&
          timeRangesOverlap(s24, e24, ob.startTime, ob.endTime)
        );
        if (!isBooked && !isBlocked) {
          const { price } = getSlotPriceForBox(activeBox, dayOfWeek, s24);
          const resolvedPrice = price || basePrice;
          list.push({
            startTime: s24,
            endTime: e24,
            price: resolvedPrice,
            label: `${formatTime12h(s24)} - ${formatTime12h(e24)} (₹${resolvedPrice})`,
          });
        }
      }
      cur += intervalMinutes;
    }
    return list;
  }, [activeBox, date, todayStr, bookings, offlineBlocks, ground.id]);

  // Reset form cleanly whenever modal opens & fetch live availability
  useEffect(() => {
    if (isOpen) {
      refreshBookings();
      setMode(defaultMode);
      const targetDate = selectedDate || todayStr;
      setDate(targetDate);
      if (selectedBox?.id) {
        setActiveBoxId(selectedBox.id);
      } else if (!activeBoxes.some(b => b.id === activeBoxId)) {
        setActiveBoxId(activeBoxes[0]?.id || '');
      }
      if (selectedStartTime && selectedEndTime) {
        setSelectedSlotKeys([`${selectedStartTime}|${selectedEndTime}`]);
        const targetBox = selectedBox || activeBox;
        const dayOfWeek = new Date(`${targetDate}T00:00:00`).getDay();
        const price = targetBox
          ? getSlotPriceForBox(targetBox, dayOfWeek, selectedStartTime).price
          : getCurrentBoxPrice(targetBox);
        setTotalAmount(price);
        setAdvanceAmount(computeAdvanceForPrice(price));
      } else {
        setSelectedSlotKeys([]);
      }
      setCustomerName('');
      setCustomerPhone('');
      setNotes('');
      setPaymentMode('CASH');
      const hasDefaultAdvance =
        ground.paymentSettings?.advanceEnabled !== false &&
        (ground.paymentSettings?.advanceValue ?? 0) > 0;
      setWalkinPayType(hasDefaultAdvance ? 'ADVANCE' : 'FULL');
      setIsSubmitting(false);
      setErrorMsg('');
      setSuccessInfo(null);
    }
  }, [isOpen, defaultMode, selectedBox, selectedDate, selectedStartTime, selectedEndTime, ground.paymentSettings?.advanceEnabled]);

  // Keep selectedSlotKeys valid & auto-select first slot if empty when date/box changes,
  // without clobbering owner-edited price/advance on background 20s refreshes.
  const prevSelectionSigRef = React.useRef<string>('');
  useEffect(() => {
    if (!isOpen || successInfo) {
      if (!isOpen) prevSelectionSigRef.current = '';
      return;
    }
    // Wait until activeBoxId has synced with selectedBox?.id before validating slots
    if (selectedBox?.id && activeBoxId !== selectedBox.id && prevSelectionSigRef.current === '') {
      return;
    }
    if (availableSlots.length === 0) {
      setSelectedSlotKeys([]);
      setTotalAmount(0);
      setAdvanceAmount(0);
      prevSelectionSigRef.current = '';
      return;
    }
    const validKeys = selectedSlotKeys.filter(k =>
      availableSlots.some(s => `${s.startTime}|${s.endTime}` === k)
    );
    const nextKeys = validKeys.length > 0 ? validKeys : [`${availableSlots[0].startTime}|${availableSlots[0].endTime}`];
    if (nextKeys.join(',') !== selectedSlotKeys.join(',')) {
      setSelectedSlotKeys(nextKeys);
    }
    const selectionSig = `${date}|${activeBoxId}|${nextKeys.join(',')}`;
    if (prevSelectionSigRef.current !== selectionSig) {
      prevSelectionSigRef.current = selectionSig;
      const sumPrice = nextKeys.reduce((sum, key) => {
        const sl = availableSlots.find(s => `${s.startTime}|${s.endTime}` === key);
        return sum + (sl?.price || 0);
      }, 0);
      setTotalAmount(sumPrice);
      const defaultAdv = computeAdvanceForPrice(sumPrice);
      setAdvanceAmount(walkinPayType === 'FULL' ? sumPrice : defaultAdv);
    }
  }, [isOpen, availableSlots, date, activeBoxId, walkinPayType, successInfo]);

  const toggleSlotKey = (key: string) => {
    setSelectedSlotKeys(prev => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter(k => k !== key) : [...prev, key];
      const sumPrice = next.reduce((sum, k) => {
        const sl = availableSlots.find(s => `${s.startTime}|${s.endTime}` === k);
        return sum + (sl?.price || 0);
      }, 0);
      setTotalAmount(sumPrice);
      const defaultAdv = computeAdvanceForPrice(sumPrice);
      setAdvanceAmount(walkinPayType === 'FULL' ? sumPrice : defaultAdv);
      return next;
    });
  };

  if (!isOpen) return null;

  const selectedSlotObjects = availableSlots.filter(s =>
    selectedSlotKeys.includes(`${s.startTime}|${s.endTime}`)
  );
  // Group contiguous slots into merged segments
  const mergedSegments: Array<{ startTime: string; endTime: string }> = [];
  for (const sl of selectedSlotObjects) {
    const last = mergedSegments[mergedSegments.length - 1];
    if (last && last.endTime === sl.startTime) {
      last.endTime = sl.endTime;
    } else {
      mergedSegments.push({ startTime: sl.startTime, endTime: sl.endTime });
    }
  }
  const timeSummaryText = mergedSegments
    .map(seg => `${formatTime12h(seg.startTime)} - ${formatTime12h(seg.endTime)}`)
    .join(', ');

  const safeTotal = Math.max(0, totalAmount || 0);
  const clampedAdvance = Math.min(safeTotal, Math.max(0, advanceAmount || 0));
  const balanceAmount = Math.max(0, safeTotal - clampedAdvance);

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    if (!activeBox) {
      setErrorMsg('Please register at least one box/court before booking.');
      return;
    }
    if (mergedSegments.length === 0) {
      setErrorMsg('Please select at least one available slot.');
      return;
    }
    if (date < todayStr || date > maxDateStr) {
      setErrorMsg('Please select a date within the next 7 days.');
      return;
    }

    if (mode === 'BOOKING') {
      if (!customerName.trim()) {
        setErrorMsg('Please enter player name.');
        return;
      }
      const cleanPhone = customerPhone.replace(/\D/g, '');
      if (cleanPhone.length < 10) {
        setErrorMsg('Please enter valid 10-digit mobile number.');
        return;
      }
      if (safeTotal <= 0) {
        setErrorMsg('Total amount must be greater than 0.');
        return;
      }

      setIsSubmitting(true);
      const res = await createOfflineBooking({
        boxId: activeBox.id,
        boxName: activeBox.name,
        groundId: ground.id,
        groundName: ground.name,
        groundArea: ground.area,
        groundPhone: ground.phone,
        groundAddress: ground.addressLine,
        date,
        startTime: mergedSegments[0].startTime,
        endTime: mergedSegments[mergedSegments.length - 1].endTime,
        segments: mergedSegments,
        totalAmount: safeTotal,
        advanceAmount: clampedAdvance,
        balanceAmount,
        playerName: customerName.trim(),
        playerPhone: cleanPhone.slice(-10),
        paymentMode,
        notes: notes.trim()
      });
      setIsSubmitting(false);

      if (!res.success || !res.booking) {
        setErrorMsg(res.message || 'This slot could not be booked. Please pick another slot.');
        return;
      }

      setSuccessInfo({
        id: res.booking.id,
        customerName: customerName.trim(),
        customerPhone: cleanPhone.slice(-10),
        boxName: activeBox.name,
        time: timeSummaryText,
        total: safeTotal,
        advance: clampedAdvance,
        balance: balanceAmount
      });
    } else {
      // Lock all selected slot segments atomically
      setIsSubmitting(true);
      const res = await lockSlotForMaintenance({
        boxId: activeBox.id,
        groundId: ground.id,
        date,
        startTime: mergedSegments[0].startTime,
        endTime: mergedSegments[mergedSegments.length - 1].endTime,
        segments: mergedSegments,
        reason: lockReason.trim() || 'Internal Turf Lock / Maintenance'
      });
      setIsSubmitting(false);
      if (!res.success) {
        setErrorMsg(res.message || 'Could not lock slot. It may already be booked.');
        return;
      }
      onClose();
    }
  };

  const handleWhatsAppSend = () => {
    if (!successInfo) return;
    const paymentLine =
      successInfo.advance > 0
        ? `🟢 *Paid Now:* ₹${successInfo.advance} (${paymentMode})`
        : `🕒 *Payment:* Pay at Turf`;
    const balanceLine =
      successInfo.balance > 0
        ? `🟠 *Balance to pay on turf:* ₹${successInfo.balance}`
        : `✅ *Payment Status:* Paid in Full`;
    const msg = `🏏 *Booking Confirmed at ${ground.name}*!\n\n` +
      `👤 *Name:* ${successInfo.customerName}\n` +
      `🏟️ *Court:* ${successInfo.boxName}\n` +
      `📅 *Date:* ${formatDateDisplay(date)}\n` +
      `⏰ *Time:* ${successInfo.time}\n` +
      `💰 *Total Amount:* ₹${successInfo.total}\n` +
      `${paymentLine}\n` +
      `${balanceLine}\n\n` +
      `📍 *Location:* ${ground.addressLine}, ${ground.area}\n` +
      `📞 *Contact:* ${ground.phone}\n\n` +
      `Please report 10 minutes prior to slot time. Thank you!`;

    const url = `https://wa.me/91${successInfo.customerPhone}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm overflow-y-auto animate-in fade-in">
      <div className="w-full max-w-lg rounded-3xl bg-white text-slate-900 shadow-2xl relative overflow-hidden my-auto border border-slate-100 max-h-[94vh] flex flex-col">
        
        {/* Top Header */}
        <div className="p-4 border-b border-slate-100 bg-white flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center space-x-2">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-white ${mode === 'BOOKING' ? 'bg-[#065f46]' : 'bg-amber-600'}`}>
              {mode === 'BOOKING' ? <Calendar className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {mode === 'BOOKING' ? 'Book Walk-in / Offline Slot' : 'Lock Slot for Maintenance'}
              </h3>
              <p className="text-[11px] text-slate-500">{ground.name}</p>
            </div>
          </div>

          <button 
            onClick={onClose} 
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Modal Screen */}
        {successInfo ? (
          <div className="p-6 text-center space-y-5 animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#065f46] flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div>
              <span className="text-xs uppercase tracking-wider font-extrabold text-[#065f46] bg-emerald-50 px-2.5 py-1 rounded-full">
                Slot Successfully Locked
              </span>
              <h4 className="text-lg font-black text-slate-900 mt-2">Offline Booking Confirmed!</h4>
              <p className="text-xs text-slate-500 mt-1">
                This slot is now locked. Online players will see it as booked.
              </p>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-left space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer:</span>
                <span className="font-bold text-slate-800">{successInfo.customerName} ({successInfo.customerPhone})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Box & Time:</span>
                <span className="font-bold text-slate-800">{successInfo.boxName} • {successInfo.time}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Paid Now:</span>
                <span className="font-bold text-[#065f46]">
                  {successInfo.advance > 0 ? `₹${successInfo.advance} (${paymentMode})` : '₹0 (Pay at Turf)'}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-700 font-bold">Balance to Collect:</span>
                <span className={`font-black ${successInfo.balance > 0 ? 'text-[#ff6813]' : 'text-emerald-700'}`}>
                  {successInfo.balance > 0 ? `₹${successInfo.balance}` : '✓ Paid in Full'}
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                onClick={handleWhatsAppSend}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center space-x-2 shadow-lg shadow-emerald-700/20 transition-transform active:scale-[0.98]"
              >
                <Send className="w-4 h-4" />
                <span>Send WhatsApp Receipt to Customer</span>
              </button>
              
              <button
                onClick={onClose}
                className="w-full py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Close & View Grid
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitBooking} className="p-4 overflow-y-auto space-y-4">
            
            {/* Mode Toggle Pills */}
            <div className="flex p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => setMode('BOOKING')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
                  mode === 'BOOKING'
                    ? 'bg-white text-emerald-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Offline / Walk-in</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('LOCK')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
                  mode === 'LOCK'
                    ? 'bg-white text-amber-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Maintenance / Lock</span>
              </button>
            </div>

            {/* Box & Slot Information Bar */}
            <div className="p-3 bg-emerald-50/60 rounded-2xl border border-emerald-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">Court / Box:</span>
                <select
                  value={activeBoxId}
                  onChange={(e) => {
                    setActiveBoxId(e.target.value);
                  }}
                  className="bg-white border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  {activeBoxes.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (₹{getCurrentBoxPrice(b)}/hr)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2.5 text-xs pt-1">
                <div>
                  <label className="text-[10px] text-slate-500 font-bold block mb-0.5">Date</label>
                  <input
                    type="date"
                    min={todayStr}
                    max={maxDateStr}
                    value={date}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      if (val < todayStr) setDate(todayStr);
                      else if (val > maxDateStr) setDate(maxDateStr);
                      else setDate(val);
                    }}
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] text-slate-500 font-bold">
                      Available Slots
                    </label>
                    {selectedSlotKeys.length > 0 && (
                      <span className="text-[10px] font-black text-[#065f46]">
                        {selectedSlotKeys.length} Selected
                      </span>
                    )}
                  </div>
                  {availableSlots.length > 0 ? (
                    <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {availableSlots.map((sl) => {
                        const key = `${sl.startTime}|${sl.endTime}`;
                        const isSelected = selectedSlotKeys.includes(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleSlotKey(key)}
                            className={`py-2 px-2 rounded-xl border text-left transition-all flex items-center justify-between text-[11px] font-bold ${
                              isSelected
                                ? 'bg-[#065f46] text-white border-[#065f46] shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                            }`}
                          >
                            <span className="truncate">{formatTime12h(sl.startTime)} - {formatTime12h(sl.endTime)}</span>
                            <span className={`ml-1 flex-shrink-0 text-[10px] ${isSelected ? 'text-emerald-200' : 'text-slate-400'}`}>
                              ₹{sl.price}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                      No upcoming available slots left for this date.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Error Banner */}
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-center space-x-2 text-rose-700 text-xs">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* BOOKING MODE FIELDS */}
            {mode === 'BOOKING' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      Player Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      <input
                        type="text"
                        placeholder="e.g. Rahul Patel"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      Mobile Number <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      <input
                        type="tel"
                        placeholder="10-digit number"
                        value={customerPhone}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '');
                          if (digits.length <= 10) {
                            setCustomerPhone(digits);
                          } else if (customerPhone.length === 10 && digits.length === 11 && digits.startsWith(customerPhone)) {
                            // Ignore accidental 11th keystroke while keeping 0/+91 paste support
                            return;
                          } else {
                            setCustomerPhone(digits.slice(-10));
                          }
                        }}
                        className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Clean Walk-in Payment Selector */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">Slot Price:</span>
                    <strong className="text-slate-900 text-sm font-black">₹{safeTotal}</strong>
                  </div>

                  {/* 2 Clear Payment Options (matching player checkout) */}
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setWalkinPayType('FULL');
                        setAdvanceAmount(safeTotal);
                      }}
                      className={`py-2 px-2 rounded-xl border text-center transition-all ${
                        walkinPayType === 'FULL'
                          ? 'bg-[#065f46] text-white border-[#065f46] shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Full Paid
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWalkinPayType('ADVANCE');
                        setAdvanceAmount(computeAdvanceForPrice(safeTotal));
                      }}
                      className={`py-2 px-2 rounded-xl border text-center transition-all ${
                        walkinPayType === 'ADVANCE'
                          ? 'bg-[#065f46] text-white border-[#065f46] shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Advance
                    </button>
                  </div>

                  {walkinPayType === 'ADVANCE' && (
                    <div>
                      <label className="text-[10px] font-bold text-slate-600 block mb-1">
                        Advance Received Now (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={safeTotal}
                        placeholder="0"
                        value={advanceAmount === 0 ? '' : advanceAmount}
                        onChange={(e) => setAdvanceAmount(Math.min(safeTotal, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-[#065f46] outline-none"
                      />
                    </div>
                  )}

                  {/* Payment Mode Selector (only if paying any amount now) */}
                  {clampedAdvance > 0 && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs font-bold text-slate-600">Paid via:</span>
                      <div className="flex space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setPaymentMode('CASH')}
                          className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                            paymentMode === 'CASH'
                              ? 'bg-[#065f46] text-white shadow-sm'
                              : 'bg-white border border-slate-200 text-slate-600'
                          }`}
                        >
                          💵 Cash
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMode('UPI')}
                          className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                            paymentMode === 'UPI'
                              ? 'bg-[#065f46] text-white shadow-sm'
                              : 'bg-white border border-slate-200 text-slate-600'
                          }`}
                        >
                          📱 UPI
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Clear 1-Line Summary */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
                    <span className="text-slate-600 font-bold">
                      Paying Now: <span className="text-[#065f46]">₹{clampedAdvance}</span>
                    </span>
                    <span className={`font-black text-xs ${balanceAmount > 0 ? 'text-[#ff6813]' : 'text-emerald-700'}`}>
                      {balanceAmount > 0 ? `Due on Turf: ₹${balanceAmount}` : '✓ Paid in Full'}
                    </span>
                  </div>
                </div>

                {/* Optional Note */}
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Notes / Requirements (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Needs 2 extra bats, requested soft ball"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>
            ) : (
              /* LOCK MODE FIELDS */
              <div className="space-y-3">
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  <p className="font-bold">⚠️ Lock Notice:</p>
                  <p className="text-[11px] mt-0.5 text-amber-700">
                    Locking this slot will make it immediately unavailable for online booking by any player in BoxKhel.
                  </p>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Reason for Locking Slot
                  </label>
                  <select
                    value={lockReason}
                    onChange={(e) => setLockReason(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white outline-none"
                  >
                    <option value="Turf Maintenance & Net Repair">Turf Maintenance & Net Repair</option>
                    <option value="Floodlights / Electrical Work">Floodlights / Electrical Work</option>
                    <option value="Heavy Rain / Wet Pitch">Heavy Rain / Wet Pitch</option>
                    <option value="Private Tournament / League">Private Tournament / League</option>
                    <option value="Personal / Family Event">Personal / Family Booking</option>
                    <option value="Other / Closed">Other Reason</option>
                  </select>
                </div>
              </div>
            )}

            {/* Bottom Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting || availableSlots.length === 0 || mergedSegments.length === 0}
                className={`w-full py-3.5 rounded-2xl text-white font-extrabold text-xs shadow-lg transition-transform active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${
                  mode === 'BOOKING'
                    ? 'bg-[#ff6813] hover:bg-[#ea580c] shadow-orange-500/25'
                    : 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/25'
                }`}
              >
                {isSubmitting
                  ? 'Confirming...'
                  : mode === 'BOOKING'
                  ? 'Confirm Offline Booking & Lock Slot'
                  : 'Lock Slot for Maintenance'}
              </button>
            </div>

          </form>
        )}

      </div>
    </div>
  );
};
