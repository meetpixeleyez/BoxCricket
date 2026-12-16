"use client";

import React, { useState, useMemo } from 'react';
import { 
  Search, 
  Filter, 
  Calendar, 
  Clock, 
  Phone, 
  MessageSquare, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Check, 
  Download, 
  ArrowUpDown,
  Banknote,
  DollarSign,
  Layers,
  ChevronDown,
  User,
  Plus,
  X
} from 'lucide-react';
import { Ground, Booking } from '@/types';
import { useApp } from '@/context/AppContext';
import { formatTime12h, formatDateDisplay, getTodayDateString } from '@/lib/dateUtils';

interface OwnerBookingsViewProps {
  ground: Ground;
  onOpenBookingModal: (mode: 'BOOKING' | 'LOCK') => void;
}

export const OwnerBookingsView: React.FC<OwnerBookingsViewProps> = ({
  ground,
  onOpenBookingModal
}) => {
  const { bookings, markBalancePaid, markBookingCompleted, cancelBooking } = useApp();
  const todayDateStr = getTodayDateString();
  const tomorrowDateStr = getTodayDateString(1);

  // Filters State
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'TOMORROW' | 'CUSTOM'>('ALL');
  const [customDate, setCustomDate] = useState<string>(todayDateStr);
  const [isDatePickerModalOpen, setIsDatePickerModalOpen] = useState(false);
  const [tempSelectedDate, setTempSelectedDate] = useState<string>(todayDateStr);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_BALANCE' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'OFFLINE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Cancel Confirmation Modal State
  const [cancelModalBooking, setCancelModalBooking] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('Customer called to cancel');

  // Filter Bookings for this ground
  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      // Must belong to this ground (resilient check)
      const matchId = b.groundId === ground.id;
      const matchName = b.groundName?.toLowerCase().trim() === ground.name?.toLowerCase().trim();
      if (!matchId && !matchName && b.groundId) {
        return false;
      }

      // Date Filter
      if (dateFilter === 'TODAY' && b.date !== todayDateStr) return false;
      if (dateFilter === 'TOMORROW' && b.date !== tomorrowDateStr) return false;
      if (dateFilter === 'CUSTOM' && b.date !== customDate) return false;

      // Status Filter
      if (statusFilter === 'PENDING_BALANCE' && (b.balanceAmount || 0) <= 0) return false;
      if (statusFilter === 'CONFIRMED' && b.status !== 'CONFIRMED') return false;
      if (statusFilter === 'COMPLETED' && b.status !== 'COMPLETED') return false;
      if (statusFilter === 'CANCELLED' && b.status !== 'CANCELLED') return false;
      if (statusFilter === 'OFFLINE' && b.bookingSource !== 'OFFLINE') return false;

      // Search Query (Name or Phone or Booking ID)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = b.playerName?.toLowerCase().includes(q);
        const matchesPhone = b.playerPhone?.includes(q);
        const matchesId = b.id?.toLowerCase().includes(q);
        if (!matchesName && !matchesPhone && !matchesId) return false;
      }

      return true;
    }).sort((a, b) => {
      // Sort by date desc, then start time desc
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.startTime.localeCompare(a.startTime);
    });
  }, [bookings, ground.id, ground.name, dateFilter, customDate, statusFilter, searchQuery, todayDateStr, tomorrowDateStr]);

  // Aggregate stats for filtered view
  const summary = useMemo(() => {
    let totalRev = 0;
    let totalPendingBal = 0;
    filteredBookings.forEach(b => {
      if (b.status !== 'CANCELLED') {
        totalRev += b.totalAmount;
        totalPendingBal += (b.balanceAmount || 0);
      }
    });
    return {
      count: filteredBookings.length,
      totalRev,
      totalPendingBal
    };
  }, [filteredBookings]);

  const handleConfirmCancel = () => {
    if (!cancelModalBooking) return;
    cancelBooking(cancelModalBooking.id, cancelReason);
    setCancelModalBooking(null);
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      
      {/* Header & Quick Action */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-black text-slate-900">Bookings & History</h3>
          <p className="text-[11px] text-slate-500">
            Date-wise records, customer contact, and payment status.
          </p>
        </div>

        <button
          onClick={() => onOpenBookingModal('BOOKING')}
          className="py-2 px-3 rounded-xl bg-[#065f46] hover:bg-emerald-800 text-white font-bold text-xs flex items-center space-x-1 shadow-sm transition-transform active:scale-95"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Walk-in</span>
        </button>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
        <input
          type="text"
          placeholder="Search by customer name, phone number, or ID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-2xl text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none shadow-sm"
        />
        {searchQuery && (
          <button 
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-2.5 text-xs text-slate-400 hover:text-slate-700 font-bold"
          >
            Clear
          </button>
        )}
      </div>

      {/* Date Filter Pills */}
      <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-xs font-bold no-scrollbar">
        <button
          onClick={() => setDateFilter('ALL')}
          className={`py-1.5 px-3 rounded-xl whitespace-nowrap transition-all ${
            dateFilter === 'ALL'
              ? 'bg-[#065f46] text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          All Dates
        </button>
        <button
          onClick={() => setDateFilter('TODAY')}
          className={`py-1.5 px-3 rounded-xl whitespace-nowrap transition-all ${
            dateFilter === 'TODAY'
              ? 'bg-[#065f46] text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          Today
        </button>
        <button
          onClick={() => setDateFilter('TOMORROW')}
          className={`py-1.5 px-3 rounded-xl whitespace-nowrap transition-all ${
            dateFilter === 'TOMORROW'
              ? 'bg-[#065f46] text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          Tomorrow
        </button>
        <button
          onClick={() => {
            setTempSelectedDate(customDate || todayDateStr);
            setIsDatePickerModalOpen(true);
          }}
          className={`py-1.5 px-3 rounded-xl whitespace-nowrap transition-all flex items-center space-x-1.5 ${
            dateFilter === 'CUSTOM'
              ? 'bg-[#065f46] text-white shadow-sm font-bold'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>{dateFilter === 'CUSTOM' ? formatDateDisplay(customDate) : 'Pick Date'}</span>
          {dateFilter === 'CUSTOM' && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                setDateFilter('ALL');
              }}
              className="ml-1 text-emerald-200 hover:text-white font-black"
              title="Clear date filter"
            >
              ×
            </span>
          )}
        </button>
      </div>

      {/* Status Filter Pills */}
      <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-[11px] font-bold no-scrollbar">
        <button
          onClick={() => setStatusFilter('ALL')}
          className={`py-1 px-2.5 rounded-lg transition-all ${
            statusFilter === 'ALL'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          All Status
        </button>
        <button
          onClick={() => setStatusFilter('PENDING_BALANCE')}
          className={`py-1 px-2.5 rounded-lg transition-all flex items-center space-x-1 ${
            statusFilter === 'PENDING_BALANCE'
              ? 'bg-[#ea580c] text-white shadow-sm font-black'
              : 'bg-orange-50 text-[#ea580c] border border-orange-200 hover:bg-orange-100'
          }`}
        >
          <span>🟠 Balance Due</span>
        </button>
        <button
          onClick={() => setStatusFilter('CONFIRMED')}
          className={`py-1 px-2.5 rounded-lg transition-all ${
            statusFilter === 'CONFIRMED'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Confirmed
        </button>
        <button
          onClick={() => setStatusFilter('OFFLINE')}
          className={`py-1 px-2.5 rounded-lg transition-all ${
            statusFilter === 'OFFLINE'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Walk-in Offline
        </button>
        <button
          onClick={() => setStatusFilter('COMPLETED')}
          className={`py-1 px-2.5 rounded-lg transition-all ${
            statusFilter === 'COMPLETED'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Completed
        </button>
        <button
          onClick={() => setStatusFilter('CANCELLED')}
          className={`py-1 px-2.5 rounded-lg transition-all ${
            statusFilter === 'CANCELLED'
              ? 'bg-rose-600 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Cancelled
        </button>
      </div>

      {/* Summary Stats Banner */}
      <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between text-xs">
        <div>
          <span className="text-slate-500 font-medium">Found:</span>{' '}
          <strong className="text-slate-900 font-extrabold">{summary.count} Bookings</strong>
        </div>
        <div>
          <span className="text-slate-500 font-medium">Total:</span>{' '}
          <strong className="text-emerald-700 font-black">₹{summary.totalRev.toLocaleString('en-IN')}</strong>
        </div>
        {summary.totalPendingBal > 0 && (
          <div>
            <span className="text-slate-500 font-medium">Pending:</span>{' '}
            <strong className="text-[#ff6813] font-black">₹{summary.totalPendingBal.toLocaleString('en-IN')}</strong>
          </div>
        )}
      </div>

      {/* Bookings Cards List */}
      {filteredBookings.length === 0 ? (
        <div className="p-8 rounded-3xl bg-white border border-slate-200 text-center space-y-2">
          <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-xs font-bold text-slate-700">No bookings match the selected filters</p>
          <p className="text-[11px] text-slate-500">
            Try switching the date or status filter to see other dates.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((b) => {
            const isConfirmed = b.status === 'CONFIRMED';
            const isCompleted = b.status === 'COMPLETED';
            const isCancelled = b.status === 'CANCELLED';

            return (
              <div
                key={b.id}
                className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3 transition-all hover:border-emerald-300"
              >
                {/* Header: Court, Date, Time & Source */}
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-[#065f46] text-xs font-black">
                        {b.boxName}
                      </span>
                      <span className="text-xs font-black text-slate-900">
                        {formatDateDisplay(b.date)}
                      </span>
                    </div>
                    <div className="flex items-center space-x-1.5 text-xs text-slate-600 font-bold mt-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{formatTime12h(b.startTime)} - {formatTime12h(b.endTime)}</span>
                    </div>
                  </div>

                  <div className="text-right space-y-1">
                    <div className="flex items-center justify-end space-x-1">
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full inline-block ${
                        b.bookingSource === 'OFFLINE'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}>
                        {b.bookingSource === 'OFFLINE' ? 'Walk-in' : 'Online'}
                      </span>
                      {b.balanceAmount > 0 ? (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-orange-100 text-[#ea580c] border border-orange-200">
                          ₹{b.balanceAmount} Due
                        </span>
                      ) : (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          ✓ Paid
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 font-medium">
                      ID: {b.id}
                    </div>
                  </div>
                </div>

                {/* Customer Details Row & 1-Tap Action */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-black text-slate-900">{b.playerName}</div>
                    <div className="text-slate-500 text-[11px] font-medium">+91 {b.playerPhone}</div>
                  </div>

                  {/* 1-Tap Call & WhatsApp */}
                  <div className="flex items-center space-x-1.5">
                    <a
                      href={`tel:${b.playerPhone}`}
                      className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 shadow-xs"
                      title="Direct Call"
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`https://wa.me/91${b.playerPhone}?text=${encodeURIComponent(`Hi ${b.playerName}, regarding your match at ${ground.name} (${formatDateDisplay(b.date)} at ${formatTime12h(b.startTime)}):`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-[#065f46] shadow-xs"
                      title="WhatsApp Customer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Optional Booking Notes */}
                {b.notes && (
                  <div className="text-[11px] text-slate-600 bg-amber-50/70 p-2 rounded-xl border border-amber-100">
                    <span className="font-bold text-amber-900">Note:</span> {b.notes}
                  </div>
                )}

                {/* Payment Breakdown */}
                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-center text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block">Total</span>
                    <span className="font-black text-slate-900">₹{b.totalAmount}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block">Advance Paid</span>
                    <span className="font-black text-[#065f46]">₹{b.advanceAmount}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block">Balance</span>
                    <span className={`font-black ${b.balanceAmount > 0 ? 'text-[#ff6813]' : 'text-emerald-700'}`}>
                      {b.balanceAmount > 0 ? `₹${b.balanceAmount}` : 'Nil'}
                    </span>
                  </div>
                </div>

                {/* UTR Reference if Online */}
                {b.utr && (
                  <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
                    <span>Reference / UTR: <strong className="text-slate-600">{b.utr}</strong></span>
                    <span>Status: <strong className={isConfirmed ? 'text-blue-700' : isCompleted ? 'text-emerald-700' : 'text-rose-700'}>{b.status}</strong></span>
                  </div>
                )}

                {/* Cancellation Details if Cancelled */}
                {isCancelled && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    <span className="font-bold">Cancelled:</span> {b.cancellationReason || 'Cancelled by customer'}
                    {b.refundAmount !== undefined && (
                      <span className="block text-[11px] mt-0.5 text-rose-700">
                        Refund Due: ₹{b.refundAmount}
                      </span>
                    )}
                  </div>
                )}

                {/* Actions Footer */}
                {isConfirmed && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <button
                      onClick={() => setCancelModalBooking(b)}
                      className="text-xs text-rose-600 hover:text-rose-800 font-bold px-2 py-1 rounded-lg hover:bg-rose-50"
                    >
                      Cancel / Release
                    </button>

                    <div className="flex items-center space-x-2">
                      {b.balanceAmount > 0 && (
                        <button
                          onClick={() => markBalancePaid(b.id)}
                          className="px-3 py-1.5 rounded-xl bg-orange-100 hover:bg-orange-200 text-[#ff6813] font-black text-xs transition-colors"
                        >
                          Collect ₹{b.balanceAmount}
                        </button>
                      )}

                      <button
                        onClick={() => markBookingCompleted(b.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#065f46] hover:bg-emerald-800 text-white font-bold text-xs transition-colors"
                      >
                        ✓ Mark Completed
                      </button>
                    </div>
                  </div>
                )}

              </div>
            );
          })}
        </div>
      )}

      {/* Cancel Modal */}
      {cancelModalBooking && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <div className="flex items-center space-x-2 text-rose-600">
              <AlertCircle className="w-5 h-5" />
              <h4 className="text-sm font-black">Cancel & Release Slot?</h4>
            </div>

            <p className="text-xs text-slate-600">
              Are you sure you want to cancel the booking for <strong>{cancelModalBooking.playerName}</strong> ({cancelModalBooking.boxName} on {formatDateDisplay(cancelModalBooking.date)})?
            </p>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Reason for Cancellation
              </label>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none"
              >
                <option value="Customer called to cancel">Customer called to cancel</option>
                <option value="Customer did not show up">Customer did not show up (No Show)</option>
                <option value="Turf maintenance / weather issue">Turf maintenance / weather issue</option>
                <option value="Double booking resolution">Double booking resolution</option>
              </select>
            </div>

            <div className="flex space-x-2 pt-2">
              <button
                onClick={() => setCancelModalBooking(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
              >
                Keep Booking
              </button>
              <button
                onClick={handleConfirmCancel}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* User-Friendly Date Picker Modal */}
      {isDatePickerModalOpen && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2 text-slate-900">
                <Calendar className="w-4 h-4 text-[#065f46]" />
                <h4 className="text-sm font-black">Select Booking Date</h4>
              </div>
              <button
                type="button"
                onClick={() => setIsDatePickerModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Preset Chips */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Quick Presets</span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setTempSelectedDate(todayDateStr)}
                  className={`py-2 px-2 text-center rounded-xl text-xs font-bold transition-all ${
                    tempSelectedDate === todayDateStr
                      ? 'bg-[#065f46] text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setTempSelectedDate(tomorrowDateStr)}
                  className={`py-2 px-2 text-center rounded-xl text-xs font-bold transition-all ${
                    tempSelectedDate === tomorrowDateStr
                      ? 'bg-[#065f46] text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => setTempSelectedDate(getTodayDateString(2))}
                  className={`py-2 px-2 text-center rounded-xl text-xs font-bold transition-all ${
                    tempSelectedDate === getTodayDateString(2)
                      ? 'bg-[#065f46] text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Day After
                </button>
              </div>
            </div>

            {/* Interactive Date Input & Live Preview */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Choose Calendar Date</span>
              <input
                type="date"
                value={tempSelectedDate}
                onChange={(e) => setTempSelectedDate(e.target.value)}
                className="w-full py-2.5 px-3 rounded-2xl border border-slate-200 bg-slate-50 text-slate-900 font-bold text-sm focus:ring-2 focus:ring-emerald-600 outline-none"
              />
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold flex items-center justify-between">
                <span>Selected:</span>
                <span>{formatDateDisplay(tempSelectedDate)}</span>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setDateFilter('ALL');
                  setIsDatePickerModalOpen(false);
                }}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Clear / All Dates
              </button>
              <button
                type="button"
                onClick={() => {
                  setCustomDate(tempSelectedDate);
                  setDateFilter('CUSTOM');
                  setIsDatePickerModalOpen(false);
                }}
                className="py-2.5 rounded-xl bg-[#065f46] hover:bg-emerald-800 text-white font-bold text-xs shadow-md shadow-emerald-900/20"
              >
                Apply Date
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
