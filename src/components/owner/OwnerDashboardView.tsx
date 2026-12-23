"use client";

import React, { useMemo } from 'react';
import Link from 'next/link';
import { 
  DollarSign, 
  TrendingUp, 
  Calendar, 
  Phone, 
  MessageSquare, 
  Plus, 
  Lock, 
  ArrowRight, 
  ChevronRight,
  Banknote,
  RefreshCw,
} from 'lucide-react';
import { Booking, Ground } from '@/types';
import { useApp } from '@/context/AppContext';
import { formatTime12h, getTodayDateString, formatBookingTimeRanges } from '@/lib/dateUtils';

interface OwnerDashboardViewProps {
  ground: Ground;
  onOpenBookingModal: (mode: 'BOOKING' | 'LOCK') => void;
  onNavigateTab: (tab: 'slots' | 'bookings' | 'turf') => void;
}

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  ground,
  onOpenBookingModal,
}) => {
  const { bookings, markBalancePaid, verifyAdvancePayment, refreshBookings } = useApp();
  const [collectingBookingId, setCollectingBookingId] = React.useState<string | null>(null);
  const [receivedConfirmBooking, setReceivedConfirmBooking] = React.useState<Booking | null>(null);
  const [notReceivedConfirmBooking, setNotReceivedConfirmBooking] = React.useState<Booking | null>(null);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const todayDateStr = getTodayDateString();

  // Filter bookings for this ground (strictly by groundId, fallback to groundName only if groundId missing)
  const groundBookings = useMemo(() => {
    return bookings.filter(b => b.groundId === ground.id || (!b.groundId && b.groundName === ground.name));
  }, [bookings, ground.id, ground.name]);

  // Today's Bookings (exclude cancelled, no-show, and temporary 5-min HELD holds)
  const todayBookings = useMemo(() => {
    return groundBookings.filter(
      b => b.date === todayDateStr && b.status !== 'CANCELLED' && b.status !== 'NO_SHOW' && b.status !== 'HELD'
    );
  }, [groundBookings, todayDateStr]);

  // Financial Metrics
  const stats = useMemo(() => {
    // Today's collections
    let todayTotal = 0;
    let todayOnlineUpi = 0;
    let todayOfflineCash = 0;
    let todayPendingBalance = 0;

    todayBookings.forEach(b => {
      todayTotal += b.totalAmount;
      const adv = b.advanceAmount || 0;
      const bal = b.balanceAmount || 0;
      const collectedBalance = Math.max(0, b.totalAmount - adv - bal);

      if (b.bookingSource === 'OFFLINE') {
        const advIsUpi = b.utr ? b.utr === 'UPI-OFFLINE-COLLECT' : b.paymentMode === 'UPI';
        if (advIsUpi) {
          todayOnlineUpi += adv;
        } else {
          todayOfflineCash += adv;
        }
        if (collectedBalance > 0) {
          if (b.paymentMode === 'UPI') {
            todayOnlineUpi += collectedBalance;
          } else {
            todayOfflineCash += collectedBalance;
          }
        }
      } else {
        // Online advance is always UPI
        todayOnlineUpi += adv;
        // Collected balance at venue uses paymentMode (defaults to Cash if unspecified)
        if (collectedBalance > 0) {
          if (b.paymentMode === 'UPI') {
            todayOnlineUpi += collectedBalance;
          } else {
            todayOfflineCash += collectedBalance;
          }
        }
      }
      todayPendingBalance += bal;
    });

    // Month-to-date
    const currentMonth = todayDateStr.slice(0, 7);
    const monthBookings = groundBookings.filter(
      b => b.date.startsWith(currentMonth) && b.status !== 'CANCELLED' && b.status !== 'NO_SHOW' && b.status !== 'HELD'
    );
    const monthTotalRevenue = monthBookings.reduce((sum, b) => sum + b.totalAmount, 0);

    return {
      todayTotal,
      todayOnlineUpi,
      todayOfflineCash,
      todayPendingBalance,
      todayMatchesCount: todayBookings.length,
      monthTotalRevenue,
      monthMatchesCount: monthBookings.length
    };
  }, [todayBookings, groundBookings, todayDateStr]);

  return (
    <div className="space-y-5 animate-in fade-in">
      
      {/* Ground Header Card */}
      <div className="p-4 rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-44 h-44 bg-white/5 rounded-full blur-2xl -mr-16 -mt-16 pointer-events-none" />
        
        <div className="relative z-10 flex items-start justify-between">
          <div>
            <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold mb-2 bg-emerald-700/60 border-emerald-500/30 text-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Turf Active & Open</span>
            </div>
            <h2 className="text-lg font-black tracking-tight">{ground.name}</h2>
            <p className="text-xs text-emerald-100/80 mt-0.5">{ground.addressLine}, {ground.area}</p>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-emerald-300 font-bold uppercase tracking-wider block">Total Courts</span>
            <span className="text-xl font-black text-white">{ground.boxes.length} Boxes</span>
          </div>
        </div>

        {/* Quick Action Buttons Bar */}
        <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-emerald-700/50">
          <button
            onClick={() => onOpenBookingModal('BOOKING')}
            className="py-2.5 px-3 rounded-2xl bg-[#ff6813] hover:bg-[#ea580c] text-white font-bold text-xs flex items-center justify-center space-x-1.5 shadow-md shadow-orange-950/20 transition-transform active:scale-[0.98]"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Offline Booking</span>
          </button>
          
          <button
            onClick={() => onOpenBookingModal('LOCK')}
            className="py-2.5 px-3 rounded-2xl bg-white/15 hover:bg-white/20 text-white font-bold text-xs flex items-center justify-center space-x-1.5 border border-white/20 transition-transform active:scale-[0.98]"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock / Maintenance</span>
          </button>
        </div>
      </div>

      {/* Revenue Metric Cards */}
      <div className="grid grid-cols-2 gap-3">
        {/* Today's Total Value */}
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold mb-1">
            <span>Today's Total</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-slate-900 tracking-tight">
            ₹{stats.todayTotal.toLocaleString('en-IN')}
          </div>
          <div className="flex items-center space-x-2 text-[10px] text-slate-500 mt-1.5">
            <span className="text-emerald-700 font-bold">📱 UPI: ₹{stats.todayOnlineUpi}</span>
            <span>•</span>
            <span className="text-amber-700 font-bold">💵 Cash: ₹{stats.todayOfflineCash}</span>
          </div>
        </div>

        {/* Pending Cash to Collect */}
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold mb-1">
            <span>Balance to Collect</span>
            <Banknote className="w-4 h-4 text-[#ff6813]" />
          </div>
          <div className="text-xl font-black text-[#ff6813] tracking-tight">
            ₹{stats.todayPendingBalance.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-500 mt-1.5 font-medium">
            Due from arriving players today
          </div>
        </div>

        {/* Today's Matches Count */}
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold mb-1">
            <span>Today's Matches</span>
            <Calendar className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-black text-slate-900 tracking-tight">
            {stats.todayMatchesCount} Slots
          </div>
          <Link 
            href="/owner?tab=slots"
            className="text-[10px] text-emerald-700 font-bold flex items-center space-x-0.5 mt-1.5 hover:underline"
          >
            <span>View Live Slot Grid</span>
            <ChevronRight className="w-3 h-3" />
          </Link>
        </div>

        {/* This Month's Revenue */}
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold mb-1">
            <span>This Month</span>
            <TrendingUp className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-black text-slate-900 tracking-tight">
            ₹{stats.monthTotalRevenue.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-500 mt-1.5 font-medium">
            Across {stats.monthMatchesCount} confirmed games
          </div>
        </div>
      </div>

      {/* Today's Schedule Feed */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <h3 className="text-sm font-bold text-slate-900">Today's Match Schedule</h3>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#065f46] text-[10px] font-extrabold">
              {todayBookings.length} Booked
            </span>
            <button
              type="button"
              onClick={async () => {
                setIsRefreshing(true);
                await refreshBookings();
                setIsRefreshing(false);
              }}
              className="p-1 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
              title="Refresh live bookings"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <Link
            href="/owner?tab=bookings"
            className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center space-x-1"
          >
            <span>All Bookings</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {todayBookings.length === 0 ? (
          <div className="p-6 rounded-3xl bg-slate-50 border border-slate-200 text-center space-y-2">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-700">No matches booked yet for today</p>
            <p className="text-[11px] text-slate-500">
              Slots are open for online booking or you can add a walk-in booking above.
            </p>
            <button
              onClick={() => onOpenBookingModal('BOOKING')}
              className="mt-2 px-4 py-2 rounded-xl bg-[#065f46] text-white text-xs font-bold"
            >
              + Add Walk-in Booking
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {todayBookings.map((b) => (
              <div 
                key={b.id}
                className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2.5 transition-all hover:border-emerald-300"
              >
                {/* Top Row: Box & Time */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-[#065f46] text-[11px] font-black">
                      {b.boxName}
                    </span>
                    <span className="text-xs font-black text-slate-900">
                      {formatBookingTimeRanges(b)}
                    </span>
                  </div>

                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                    b.bookingSource === 'OFFLINE'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}>
                    {b.bookingSource === 'OFFLINE' ? 'Walk-in / Cash' : 'Online Booking'}
                  </span>
                </div>

                {/* Middle Row: Player Info & Contact */}
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <h4 className="text-xs font-black text-slate-800">{b.playerName}</h4>
                    <div className="flex items-center space-x-1.5">
                      <span className="text-[11px] text-slate-500 font-medium">
                        {b.playerPhone?.startsWith('+') ? b.playerPhone : `+91 ${b.playerPhone}`}
                      </span>
                      {b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && !b.advanceVerified && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800">
                          Verify UTR
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 1-Tap Action Call & WhatsApp */}
                  <div className="flex items-center space-x-1.5">
                    <a
                      href={`tel:${b.playerPhone}`}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                      title="Direct Call"
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`https://wa.me/91${(b.playerPhone || '').replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(`Hi ${b.playerName}, regarding your match today at ${ground.name} (${formatBookingTimeRanges(b)}):`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#065f46] transition-colors"
                      title="WhatsApp Chat"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Advance UTR Verification Prompt */}
                {b.bookingSource !== 'OFFLINE' && b.advanceAmount > 0 && !b.advanceVerified && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-950">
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
                        className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10.5px]"
                      >
                        ✓ Advance Received
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotReceivedConfirmBooking(b)}
                        className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[10.5px]"
                      >
                        ✕ Not Received
                      </button>
                    </div>
                  </div>
                )}

                {/* Bottom Row: Payment Breakdown & Collect Action */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center space-x-2">
                    <span className="text-slate-500 text-[11px]">
                      Advance: <strong className="text-slate-800">₹{b.advanceAmount}</strong>
                    </span>
                    <span className="text-slate-300">•</span>
                    {b.balanceAmount > 0 ? (
                      <span className="text-[11px]">
                        Balance Due: <strong className="text-[#ff6813]">₹{b.balanceAmount}</strong>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-700">
                        ✓ Fully Paid
                      </span>
                    )}
                  </div>

                  {/* Collect Remaining Balance Button (hidden while online advance UTR verification is pending) */}
                  {b.balanceAmount > 0 && (b.bookingSource === 'OFFLINE' || b.advanceAmount <= 0 || b.advanceVerified) && (
                    collectingBookingId === b.id ? (
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            markBalancePaid(b.id, 'CASH');
                            setCollectingBookingId(null);
                          }}
                          className="px-2 py-1 rounded-lg bg-emerald-700 text-white text-[10px] font-bold"
                        >
                          💵 Cash
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            markBalancePaid(b.id, 'UPI');
                            setCollectingBookingId(null);
                          }}
                          className="px-2 py-1 rounded-lg bg-blue-700 text-white text-[10px] font-bold"
                        >
                          📱 UPI
                        </button>
                        <button
                          type="button"
                          onClick={() => setCollectingBookingId(null)}
                          className="px-1.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCollectingBookingId(b.id)}
                        className="px-2.5 py-1 rounded-xl bg-orange-50 hover:bg-orange-100 text-[#ff6813] border border-orange-200 text-[11px] font-bold transition-colors"
                      >
                        Collect Balance ₹{b.balanceAmount}
                      </button>
                    )
                  )}
                </div>

              </div>
            ))}
          </div>
        )}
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

    </div>
  );
};
