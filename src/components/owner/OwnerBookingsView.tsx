"use client";

import React, { useState, useMemo } from 'react';
import { 
  Search, 
  Calendar, 
  Clock, 
  Phone, 
  MessageSquare, 
  AlertCircle, 
  Plus, 
  X,
  SlidersHorizontal,
  ChevronDown
} from 'lucide-react';
import { Ground, Booking } from '@/types';
import { useApp } from '@/context/AppContext';
import { formatTime12h, formatDateDisplay, getTodayDateString, formatBookingTimeRanges, getBookingStartTime } from '@/lib/dateUtils';

interface OwnerBookingsViewProps {
  ground: Ground;
  onOpenBookingModal: (mode: 'BOOKING' | 'LOCK') => void;
}

export const OwnerBookingsView: React.FC<OwnerBookingsViewProps> = ({
  ground,
  onOpenBookingModal
}) => {
  const { bookings, markBookingCompleted, cancelBooking, verifyAdvancePayment, markBookingRefunded } = useApp();
  const [completingBooking, setCompletingBooking] = useState<Booking | null>(null);
  const [receivedConfirmBooking, setReceivedConfirmBooking] = useState<Booking | null>(null);
  const [notReceivedConfirmBooking, setNotReceivedConfirmBooking] = useState<Booking | null>(null);
  const [refundConfirmBooking, setRefundConfirmBooking] = useState<Booking | null>(null);
  const todayDateStr = getTodayDateString();
  const tomorrowDateStr = getTodayDateString(1);

  // Filters State
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'TOMORROW' | 'CUSTOM'>('ALL');
  const [customDate, setCustomDate] = useState<string>(todayDateStr);
  const [isDatePickerModalOpen, setIsDatePickerModalOpen] = useState(false);
  const [tempSelectedDate, setTempSelectedDate] = useState<string>(todayDateStr);
  const dateInputRef = React.useRef<HTMLInputElement>(null);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [actionFilter, setActionFilter] = useState<'ALL' | 'VERIFY_UTR' | 'BALANCE_DUE' | 'REFUND_DUE'>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Cancel Confirmation Modal State
  const [cancelModalBooking, setCancelModalBooking] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('Customer called to cancel');

  // Base bookings for this ground + date + search (used for live filter counts)
  const baseScopedBookings = useMemo(() => {
    return bookings.filter(b => {
      if (b.status === 'HELD') return false;
      const matchId = b.groundId === ground.id;
      const matchName = b.groundName?.toLowerCase().trim() === ground.name?.toLowerCase().trim();
      if (b.groundId ? !matchId : !matchName) return false;

      if (dateFilter === 'TODAY' && b.date !== todayDateStr) return false;
      if (dateFilter === 'TOMORROW' && b.date !== tomorrowDateStr) return false;
      if (dateFilter === 'CUSTOM' && b.date !== customDate) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = b.playerName?.toLowerCase().includes(q);
        const matchesPhone = b.playerPhone?.includes(q);
        const matchesId = b.id?.toLowerCase().includes(q);
        if (!matchesName && !matchesPhone && !matchesId) return false;
      }

      return true;
    });
  }, [bookings, ground.id, ground.name, dateFilter, customDate, searchQuery, todayDateStr, tomorrowDateStr]);

  // Live badge counts for pills
  const filterCounts = useMemo(() => {
    let all = 0;
    let confirmed = 0;
    let completed = 0;
    let cancelled = 0;
    let verifyUtr = 0;
    let balanceDue = 0;
    let refundDue = 0;

    baseScopedBookings.forEach(b => {
      all++;
      if (b.status === 'CONFIRMED') confirmed++;
      else if (b.status === 'COMPLETED') completed++;
      else if (b.status === 'CANCELLED' || b.status === 'NO_SHOW') cancelled++;

      if (b.status === 'CONFIRMED' && b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && !b.advanceVerified) {
        verifyUtr++;
      }
      if (b.status === 'CONFIRMED' && (b.balanceAmount || 0) > 0) {
        balanceDue++;
      }
      if (b.status === 'CANCELLED' && b.paymentStatus === 'REFUND_DUE' && (b.refundAmount || 0) > 0) {
        refundDue++;
      }
    });

    return { all, confirmed, completed, cancelled, verifyUtr, balanceDue, refundDue };
  }, [baseScopedBookings]);

  // Filter Bookings for display
  const filteredBookings = useMemo(() => {
    return baseScopedBookings.filter(b => {
      // Status Filter (Lifecycle)
      if (statusFilter === 'CONFIRMED' && b.status !== 'CONFIRMED') return false;
      if (statusFilter === 'COMPLETED' && b.status !== 'COMPLETED') return false;
      if (statusFilter === 'CANCELLED' && b.status !== 'CANCELLED' && b.status !== 'NO_SHOW') return false;

      // Action Filter (Payment / Verification)
      if (actionFilter === 'VERIFY_UTR') {
        if (!(b.status === 'CONFIRMED' && b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && !b.advanceVerified)) {
          return false;
        }
      } else if (actionFilter === 'BALANCE_DUE') {
        if (!(b.status === 'CONFIRMED' && (b.balanceAmount || 0) > 0)) {
          return false;
        }
      } else if (actionFilter === 'REFUND_DUE') {
        if (!(b.status === 'CANCELLED' && b.paymentStatus === 'REFUND_DUE' && (b.refundAmount || 0) > 0)) {
          return false;
        }
      }

      // Source Filter (Online vs Walk-in)
      if (sourceFilter === 'ONLINE' && b.bookingSource === 'OFFLINE') return false;
      if (sourceFilter === 'OFFLINE' && b.bookingSource !== 'OFFLINE') return false;

      return true;
    }).sort((a, b) => {
      // Sort by date desc, then start time desc
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return getBookingStartTime(b).localeCompare(getBookingStartTime(a));
    });
  }, [baseScopedBookings, statusFilter, actionFilter, sourceFilter]);

  // Aggregate stats for filtered view
  const summary = useMemo(() => {
    let totalRev = 0;
    let totalPendingBal = 0;
    filteredBookings.forEach(b => {
      if (b.status !== 'CANCELLED' && b.status !== 'NO_SHOW') {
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
    cancelBooking(cancelModalBooking.id, cancelReason, { isOwnerAction: true });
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

      {/* Compact Date + Filters Row */}
      <div className="flex items-center justify-between gap-2">
        {/* Date Selector Trigger */}
        <button
          type="button"
          onClick={() => {
            setTempSelectedDate(dateFilter === 'CUSTOM' ? customDate : todayDateStr);
            setIsDatePickerModalOpen(true);
          }}
          className={`flex items-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
            dateFilter !== 'ALL'
              ? 'bg-[#065f46] text-white border-[#065f46] shadow-sm'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 shadow-2xs'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>
            {dateFilter === 'ALL'
              ? 'All Dates'
              : dateFilter === 'TODAY'
              ? 'Today'
              : dateFilter === 'TOMORROW'
              ? 'Tomorrow'
              : formatDateDisplay(customDate)}
          </span>
          <ChevronDown className="w-3.5 h-3.5 opacity-75" />
        </button>

        {/* Source & Payment Filter Modal Trigger */}
        <div className="flex items-center space-x-1.5">
          {(dateFilter !== 'ALL' || actionFilter !== 'ALL' || sourceFilter !== 'ALL' || statusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setDateFilter('ALL');
                setStatusFilter('ALL');
                setActionFilter('ALL');
                setSourceFilter('ALL');
              }}
              className="py-2 px-2.5 rounded-xl text-[11px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsFilterModalOpen(true)}
            className={`flex items-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
              actionFilter !== 'ALL' || sourceFilter !== 'ALL'
                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 shadow-2xs'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {(actionFilter !== 'ALL' || sourceFilter !== 'ALL') && (
              <span className="px-1.5 py-0.2 rounded-full bg-orange-500 text-white text-[10px] font-black">
                {(actionFilter !== 'ALL' ? 1 : 0) + (sourceFilter !== 'ALL' ? 1 : 0)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Segmented Status Tabs (Fits 100% width cleanly with zero clipping) */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200/70 text-[11px] font-bold">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`py-2 px-1 rounded-xl text-center transition-all truncate ${
            statusFilter === 'ALL'
              ? 'bg-white text-slate-900 shadow-sm font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          All ({filterCounts.all})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('CONFIRMED')}
          className={`py-2 px-1 rounded-xl text-center transition-all truncate ${
            statusFilter === 'CONFIRMED'
              ? 'bg-white text-blue-700 shadow-sm font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Active ({filterCounts.confirmed})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('COMPLETED')}
          className={`py-2 px-1 rounded-xl text-center transition-all truncate ${
            statusFilter === 'COMPLETED'
              ? 'bg-white text-emerald-700 shadow-sm font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Done ({filterCounts.completed})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('CANCELLED')}
          className={`py-2 px-1 rounded-xl text-center transition-all truncate ${
            statusFilter === 'CANCELLED'
              ? 'bg-white text-rose-700 shadow-sm font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Cancelled ({filterCounts.cancelled})
        </button>
      </div>

      {/* Contextual Pending Action Alerts (Only shown when count > 0 or filter active) */}
      {(filterCounts.verifyUtr > 0 || filterCounts.balanceDue > 0 || filterCounts.refundDue > 0 || sourceFilter !== 'ALL' || actionFilter !== 'ALL') && (
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-0.5 text-[11px] font-bold no-scrollbar">
          {(filterCounts.balanceDue > 0 || actionFilter === 'BALANCE_DUE') && (
            <button
              type="button"
              onClick={() => setActionFilter(prev => prev === 'BALANCE_DUE' ? 'ALL' : 'BALANCE_DUE')}
              className={`py-1 px-2.5 rounded-xl whitespace-nowrap flex-shrink-0 transition-all ${
                actionFilter === 'BALANCE_DUE'
                  ? 'bg-[#ea580c] text-white shadow-sm'
                  : 'bg-orange-50 text-[#ea580c] border border-orange-200 hover:bg-orange-100'
              }`}
            >
              🟠 {filterCounts.balanceDue} Balance Due
            </button>
          )}
          {(filterCounts.verifyUtr > 0 || actionFilter === 'VERIFY_UTR') && (
            <button
              type="button"
              onClick={() => setActionFilter(prev => prev === 'VERIFY_UTR' ? 'ALL' : 'VERIFY_UTR')}
              className={`py-1 px-2.5 rounded-xl whitespace-nowrap flex-shrink-0 transition-all ${
                actionFilter === 'VERIFY_UTR'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              ⏳ {filterCounts.verifyUtr} Verify UTR
            </button>
          )}
          {(filterCounts.refundDue > 0 || actionFilter === 'REFUND_DUE') && (
            <button
              type="button"
              onClick={() => setActionFilter(prev => prev === 'REFUND_DUE' ? 'ALL' : 'REFUND_DUE')}
              className={`py-1 px-2.5 rounded-xl whitespace-nowrap flex-shrink-0 transition-all ${
                actionFilter === 'REFUND_DUE'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
              }`}
            >
              💸 {filterCounts.refundDue} Refund Due
            </button>
          )}
          {sourceFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSourceFilter('ALL')}
              className="py-1 px-2.5 rounded-xl whitespace-nowrap flex-shrink-0 bg-slate-800 text-white flex items-center space-x-1"
            >
              <span>{sourceFilter === 'ONLINE' ? 'Online Only' : 'Walk-in Only'}</span>
              <span className="opacity-75">×</span>
            </button>
          )}
        </div>
      )}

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
            const isCancelled = b.status === 'CANCELLED' || b.status === 'NO_SHOW';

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
                      <span>{formatBookingTimeRanges(b)}</span>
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
                    <div className="text-slate-500 text-[11px] font-medium">
                      {b.playerPhone?.startsWith('+') ? b.playerPhone : `+91 ${b.playerPhone}`}
                    </div>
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
                      href={`https://wa.me/91${(b.playerPhone || '').replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(`Hi ${b.playerName}, regarding your match at ${ground.name} (${formatDateDisplay(b.date)} • ${formatBookingTimeRanges(b)}):`)}`}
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

                {/* UTR Reference & Booking Status Row (always show status even if UTR is absent) */}
                <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
                  <span>
                    {b.utr ? (
                      <>Reference / UTR: <strong className="text-slate-600">{b.utr}</strong></>
                    ) : (
                      <>Source: <strong className="text-slate-600">{b.bookingSource === 'OFFLINE' ? 'Walk-in' : 'Online'}</strong></>
                    )}
                  </span>
                  <span className="flex items-center space-x-1.5">
                    {b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && (
                      <span className={`font-bold ${b.advanceVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {b.advanceVerified ? 'Advance Verified ✓' : 'Pending Verification'}
                      </span>
                    )}
                    {b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && <span>•</span>}
                    <span>Status: <strong className={isConfirmed ? 'text-blue-700' : isCompleted ? 'text-emerald-700' : 'text-rose-700'}>{b.status}</strong></span>
                  </span>
                </div>

                {/* Advance Payment Verification Prompt for Owner */}
                {isConfirmed && b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && !b.advanceVerified && (
                  <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-amber-950 font-extrabold">
                        Advance UPI Check: ₹{b.advanceAmount}
                      </span>
                      {b.utr && (
                        <span className="font-mono text-[10px] bg-white/80 px-1.5 py-0.5 rounded border border-amber-200 text-amber-900">
                          UTR: {b.utr}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-end space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setReceivedConfirmBooking(b)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer transition-colors"
                      >
                        ✓ Advance Received
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotReceivedConfirmBooking(b)}
                        className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer transition-colors"
                      >
                        ✕ Not Received
                      </button>
                    </div>
                  </div>
                )}

                {/* Cancellation Details if Cancelled / No Show */}
                {isCancelled && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold">{b.status === 'NO_SHOW' ? 'No Show:' : 'Cancelled:'}</span>{' '}
                      {b.cancellationReason || 'Cancelled by customer'}
                      {b.refundAmount !== undefined && b.refundAmount > 0 && (
                        <span className="block text-[11px] mt-0.5 text-rose-700 font-bold">
                          {b.paymentStatus === 'REFUNDED'
                            ? `Refunded: ₹${b.refundAmount} ✓`
                            : `Refund Due: ₹${b.refundAmount}`}
                        </span>
                      )}
                    </div>
                    {b.paymentStatus === 'REFUND_DUE' && (b.refundAmount || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setRefundConfirmBooking(b)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex-shrink-0"
                      >
                        ✓ Mark Refunded
                      </button>
                    )}
                  </div>
                )}

                {/* Actions Footer (hidden while online advance UTR verification is pending) */}
                {isConfirmed && !(b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && !b.advanceVerified) && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <button
                      onClick={() => {
                        setCancelReason('Customer called to cancel');
                        setCancelModalBooking(b);
                      }}
                      className="text-xs text-rose-600 hover:text-rose-800 font-bold px-2 py-1 rounded-lg hover:bg-rose-50"
                    >
                      Cancel / Release
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (b.balanceAmount > 0) {
                          setCompletingBooking(b);
                        } else {
                          markBookingCompleted(b.id);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#065f46] hover:bg-emerald-800 text-white font-bold text-xs transition-colors"
                    >
                      {b.balanceAmount > 0
                        ? `✓ Collect ₹${b.balanceAmount} & Done`
                        : '✓ Done'}
                    </button>
                  </div>
                )}

              </div>
            );
          })}
        </div>
      )}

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

      {/* Confirm Refund Paid Modal */}
      {refundConfirmBooking && (
        <div className="fixed inset-0 z-[135] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <h4 className="text-sm font-black text-slate-900">Confirm Refund Sent?</h4>
            <p className="text-xs text-slate-600">
              Have you already refunded <strong className="text-rose-700">₹{refundConfirmBooking.refundAmount}</strong> to{' '}
              <strong>{refundConfirmBooking.playerName}</strong>? This action marks the refund as completed.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRefundConfirmBooking(null)}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  markBookingRefunded(refundConfirmBooking.id);
                  setRefundConfirmBooking(null);
                }}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs"
              >
                Yes, Mark Refunded
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collect Balance & Complete Confirmation Modal */}
      {completingBooking && (
        <div className="fixed inset-0 z-[135] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <h4 className="text-sm font-black text-slate-900">Collect Remaining Balance &amp; Mark Done?</h4>
            <p className="text-xs text-slate-600">
              <strong>{completingBooking.playerName}</strong> still has{' '}
              <strong className="text-[#ff6813]">₹{completingBooking.balanceAmount}</strong> balance due. How did you collect it?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  markBookingCompleted(completingBooking.id, { collectBalance: true, paymentMode: 'CASH' });
                  setCompletingBooking(null);
                }}
                className="py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs"
              >
                💵 Cash
              </button>
              <button
                type="button"
                onClick={() => {
                  markBookingCompleted(completingBooking.id, { collectBalance: true, paymentMode: 'UPI' });
                  setCompletingBooking(null);
                }}
                className="py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs"
              >
                📱 UPI
              </button>
            </div>
            <button
              type="button"
              onClick={() => setCompletingBooking(null)}
              className="w-full py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Filters Sheet Modal */}
      {isFilterModalOpen && (
        <div className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-white p-5 text-slate-900 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <SlidersHorizontal className="w-4 h-4 text-[#065f46]" />
                <h4 className="text-sm font-black">Filter Bookings</h4>
              </div>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Booking Source */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Booking Source</span>
              <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                {(['ALL', 'ONLINE', 'OFFLINE'] as const).map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSourceFilter(src)}
                    className={`py-2 px-2 rounded-xl border transition-all ${
                      sourceFilter === src
                        ? 'bg-[#065f46] text-white border-[#065f46] shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {src === 'ALL' ? 'All Sources' : src === 'ONLINE' ? 'Online' : 'Walk-in'}
                  </button>
                ))}
              </div>
            </div>

            {/* Payment & Action Filter */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Payment &amp; Action</span>
              <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActionFilter('ALL')}
                  className={`py-2 px-3 rounded-xl border text-left transition-all ${
                    actionFilter === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  All Payments
                </button>
                <button
                  type="button"
                  onClick={() => setActionFilter('BALANCE_DUE')}
                  className={`py-2 px-3 rounded-xl border text-left transition-all ${
                    actionFilter === 'BALANCE_DUE'
                      ? 'bg-[#ea580c] text-white border-[#ea580c]'
                      : 'bg-orange-50 text-[#ea580c] border-orange-200'
                  }`}
                >
                  🟠 Balance Due ({filterCounts.balanceDue})
                </button>
                <button
                  type="button"
                  onClick={() => setActionFilter('VERIFY_UTR')}
                  className={`py-2 px-3 rounded-xl border text-left transition-all ${
                    actionFilter === 'VERIFY_UTR'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  ⏳ Verify UTR ({filterCounts.verifyUtr})
                </button>
                <button
                  type="button"
                  onClick={() => setActionFilter('REFUND_DUE')}
                  className={`py-2 px-3 rounded-xl border text-left transition-all ${
                    actionFilter === 'REFUND_DUE'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  💸 Refund Due ({filterCounts.refundDue})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setSourceFilter('ALL');
                  setActionFilter('ALL');
                  setIsFilterModalOpen(false);
                }}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="py-2.5 rounded-xl bg-[#065f46] hover:bg-emerald-800 text-white font-bold text-xs shadow-md"
              >
                Apply Filters
              </button>
            </div>
          </div>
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
                  onClick={() => {
                    try {
                      dateInputRef.current?.showPicker?.();
                    } catch {}
                    dateInputRef.current?.focus();
                  }}
                  className={`py-2 px-2 text-center rounded-xl text-xs font-bold transition-all ${
                    tempSelectedDate !== todayDateStr && tempSelectedDate !== tomorrowDateStr
                      ? 'bg-[#065f46] text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Custom Date
                </button>
              </div>
            </div>

            {/* Interactive Date Input & Live Preview */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Choose Calendar Date</span>
              <input
                ref={dateInputRef}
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
