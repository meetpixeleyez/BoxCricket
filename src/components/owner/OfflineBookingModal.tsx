"use client";

import React, { useState, useEffect } from 'react';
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
import { formatTime12h, formatDateDisplay } from '@/lib/dateUtils';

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
  selectedDate = new Date().toISOString().split('T')[0],
  selectedStartTime = '20:00',
  selectedEndTime = '21:00',
  defaultMode = 'BOOKING'
}) => {
  const { createOfflineBooking, lockSlotForMaintenance } = useApp();

  const [mode, setMode] = useState<'BOOKING' | 'LOCK'>(defaultMode);
  
  // Box selection
  const [activeBoxId, setActiveBoxId] = useState<string>(selectedBox?.id || ground.boxes[0]?.id || '');
  const activeBox = ground.boxes.find(b => b.id === activeBoxId) || ground.boxes[0] || selectedBox;

  const computeAdvanceForPrice = (price: number) => {
    const ps = ground.paymentSettings;
    if (ps?.advanceEnabled === false) return 0;
    if (ps?.advanceType === 'FIXED') return Math.min(price, ps.advanceValue || 0);
    const pct = ps?.advanceValue ?? 0;
    return Math.round((price * pct) / 100);
  };

  // Sync mode and selections whenever modal opens or props change
  useEffect(() => {
    if (isOpen) {
      setMode(defaultMode);
      const targetDate = selectedDate || date;
      const targetStart = selectedStartTime || startTime;
      const dayOfWeek = targetDate ? new Date(`${targetDate}T00:00:00`).getDay() : new Date().getDay();
      if (selectedBox?.id) {
        setActiveBoxId(selectedBox.id);
        const price = targetStart
          ? getSlotPriceForBox(selectedBox, dayOfWeek, targetStart).price
          : getCurrentBoxPrice(selectedBox);
        setTotalAmount(price);
        setAdvanceAmount(computeAdvanceForPrice(price));
      }
      if (selectedDate) setDate(selectedDate);
      if (selectedStartTime) setStartTime(selectedStartTime);
      if (selectedEndTime) setEndTime(selectedEndTime);
      setErrorMsg('');
      setSuccessInfo(null);
    }
  }, [isOpen, defaultMode, selectedBox, selectedDate, selectedStartTime, selectedEndTime]);

  // Date and Time
  const [date, setDate] = useState<string>(selectedDate);
  const [startTime, setStartTime] = useState<string>(selectedStartTime);
  const [endTime, setEndTime] = useState<string>(selectedEndTime);

  // Customer Details (for BOOKING mode)
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const initialPrice = getCurrentBoxPrice(activeBox);
  const [totalAmount, setTotalAmount] = useState<number>(initialPrice);
  const [advanceAmount, setAdvanceAmount] = useState<number>(computeAdvanceForPrice(initialPrice));
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI'>('CASH');
  const [notes, setNotes] = useState('');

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
    advance: number;
    balance: number;
  } | null>(null);

  if (!isOpen) return null;

  const balanceAmount = Math.max(0, totalAmount - advanceAmount);

  const handleSubmitBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (mode === 'BOOKING') {
      if (!customerName.trim()) {
        setErrorMsg('Please enter customer / captain name.');
        return;
      }
      const cleanPhone = customerPhone.replace(/\D/g, '');
      if (cleanPhone.length < 10) {
        setErrorMsg('Please enter valid 10-digit mobile number.');
        return;
      }
      if (totalAmount <= 0) {
        setErrorMsg('Total amount must be greater than 0.');
        return;
      }

      const newBooking = createOfflineBooking({
        boxId: activeBox.id,
        boxName: activeBox.name,
        groundId: ground.id,
        groundName: ground.name,
        groundArea: ground.area,
        groundPhone: ground.phone,
        groundAddress: ground.addressLine,
        date,
        startTime,
        endTime,
        totalAmount,
        advanceAmount,
        balanceAmount,
        playerName: customerName.trim(),
        playerPhone: cleanPhone.slice(-10),
        paymentMode,
        notes: notes.trim()
      });

      setSuccessInfo({
        id: newBooking.id,
        customerName: customerName.trim(),
        customerPhone: cleanPhone.slice(-10),
        boxName: activeBox.name,
        time: `${formatTime12h(startTime)} - ${formatTime12h(endTime)}`,
        advance: advanceAmount,
        balance: balanceAmount
      });
    } else {
      // Lock slot
      lockSlotForMaintenance({
        boxId: activeBox.id,
        groundId: ground.id,
        date,
        startTime,
        endTime,
        reason: lockReason.trim() || 'Internal Turf Lock / Maintenance'
      });
      onClose();
    }
  };

  const handleWhatsAppSend = () => {
    if (!successInfo) return;
    const msg = `🏏 *Booking Confirmed at ${ground.name}*!\n\n` +
      `👤 *Name:* ${successInfo.customerName}\n` +
      `🏟️ *Court:* ${successInfo.boxName}\n` +
      `📅 *Date:* ${formatDateDisplay(date)}\n` +
      `⏰ *Time:* ${successInfo.time}\n` +
      `💰 *Total Amount:* ₹${totalAmount}\n` +
      `🟢 *Advance Received:* ₹${successInfo.advance} (${paymentMode})\n` +
      `🟠 *Balance to pay on turf:* ₹${successInfo.balance}\n\n` +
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
                <span className="text-slate-500">Advance Paid:</span>
                <span className="font-bold text-[#065f46]">₹{successInfo.advance} ({paymentMode})</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-700 font-bold">Balance to Collect:</span>
                <span className="font-black text-[#ff6813]">₹{successInfo.balance}</span>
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
                    const b = ground.boxes.find(item => item.id === e.target.value);
                    if (b) {
                      const dayOfWeek = date ? new Date(`${date}T00:00:00`).getDay() : new Date().getDay();
                      const price = startTime
                        ? getSlotPriceForBox(b, dayOfWeek, startTime).price
                        : getCurrentBoxPrice(b);
                      setTotalAmount(price);
                      setAdvanceAmount(computeAdvanceForPrice(price));
                    }
                  }}
                  className="bg-white border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  {ground.boxes.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (₹{getCurrentBoxPrice(b)}/hr)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div>
                  <label className="text-[10px] text-slate-500 font-bold block mb-0.5">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 font-bold block mb-0.5">Slot Time (Start - End)</label>
                  <div className="flex items-center space-x-1">
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-1.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none"
                    />
                    <span className="text-slate-400 font-bold">-</span>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-1.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none"
                    />
                  </div>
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
                      Customer / Captain Name <span className="text-red-500">*</span>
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
                        maxLength={10}
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Pricing & Advance breakdown */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-600 block mb-1">
                        Total Price (₹)
                      </label>
                      <input
                        type="number"
                        value={totalAmount}
                        onChange={(e) => setTotalAmount(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-600 block mb-1">
                        Advance Received (₹)
                      </label>
                      <input
                        type="number"
                        value={advanceAmount}
                        onChange={(e) => setAdvanceAmount(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-[#065f46] outline-none"
                      />
                    </div>
                  </div>

                  {/* Payment Mode Selector */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-bold text-slate-600">Advance Paid via:</span>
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
                        📱 Direct UPI
                      </button>
                    </div>
                  </div>

                  {/* Balance Display */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
                    <span className="text-slate-500 font-medium">Balance to collect on turf:</span>
                    <span className="font-black text-[#ff6813] text-sm">
                      ₹{balanceAmount}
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
                className={`w-full py-3.5 rounded-2xl text-white font-extrabold text-xs shadow-lg transition-transform active:scale-[0.98] ${
                  mode === 'BOOKING'
                    ? 'bg-[#ff6813] hover:bg-[#ea580c] shadow-orange-500/25'
                    : 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/25'
                }`}
              >
                {mode === 'BOOKING' ? 'Confirm Offline Booking & Lock Slot' : 'Lock Slot for Maintenance'}
              </button>
            </div>

          </form>
        )}

      </div>
    </div>
  );
};
