"use client";

import React, { useMemo } from 'react';
import Link from 'next/link';
import { 
  DollarSign, 
  TrendingUp, 
  Calendar, 
  Clock, 
  Users, 
  Phone, 
  MessageSquare, 
  CheckCircle2, 
  AlertCircle, 
  Plus, 
  Lock, 
  ArrowRight, 
  ShieldCheck, 
  Sparkles,
  Check,
  ChevronRight,
  Layers,
  Banknote,
  Smartphone
} from 'lucide-react';
import { Ground, Booking } from '@/types';
import { useApp } from '@/context/AppContext';
import { formatTime12h, formatDateDisplay, getTodayDateString } from '@/lib/dateUtils';

interface OwnerDashboardViewProps {
  ground: Ground;
  onOpenBookingModal: (mode: 'BOOKING' | 'LOCK') => void;
  onNavigateTab: (tab: 'slots' | 'bookings' | 'turf') => void;
}

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  ground,
  onOpenBookingModal,
  onNavigateTab
}) => {
  const { bookings, markBalancePaid, markBookingCompleted } = useApp();
  const todayDateStr = getTodayDateString();

  // Filter bookings for this ground
  const groundBookings = useMemo(() => {
    return bookings.filter(b => b.groundId === ground.id || b.groundName === ground.name);
  }, [bookings, ground.id, ground.name]);

  // Today's Bookings
  const todayBookings = useMemo(() => {
    return groundBookings.filter(b => b.date === todayDateStr && b.status !== 'CANCELLED');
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
      if (b.bookingSource === 'OFFLINE' || b.paymentMode === 'CASH') {
        todayOfflineCash += (b.advanceAmount || 0);
      } else {
        todayOnlineUpi += (b.advanceAmount || 0);
      }
      todayPendingBalance += (b.balanceAmount || 0);
    });

    // Month-to-date
    const currentMonth = todayDateStr.slice(0, 7);
    const monthBookings = groundBookings.filter(b => b.date.startsWith(currentMonth) && b.status !== 'CANCELLED');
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
            <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-emerald-700/60 border border-emerald-500/30 text-[11px] font-bold text-emerald-200 mb-2">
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
                      {formatTime12h(b.startTime)} - {formatTime12h(b.endTime)}
                    </span>
                  </div>

                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                    b.bookingSource === 'OFFLINE'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}>
                    {b.bookingSource === 'OFFLINE' ? 'Walk-in / Cash' : 'Online App'}
                  </span>
                </div>

                {/* Middle Row: Player Info & Contact */}
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <h4 className="text-xs font-black text-slate-800">{b.playerName}</h4>
                    <span className="text-[11px] text-slate-500 font-medium">+91 {b.playerPhone}</span>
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
                      href={`https://wa.me/91${b.playerPhone}?text=${encodeURIComponent(`Hi ${b.playerName}, regarding your match today at ${ground.name} (${formatTime12h(b.startTime)}):`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#065f46] transition-colors"
                      title="WhatsApp Chat"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Bottom Row: Payment Breakdown & Collect Action */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center space-x-2">
                    <span className="text-slate-500 text-[11px]">
                      Adv: <strong className="text-slate-800">₹{b.advanceAmount}</strong>
                    </span>
                    <span className="text-slate-300">•</span>
                    {b.balanceAmount > 0 ? (
                      <span className="text-[11px]">
                        Bal: <strong className="text-[#ff6813]">₹{b.balanceAmount} Due</strong>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-700">
                        ✓ Fully Paid
                      </span>
                    )}
                  </div>

                  {/* Mark Balance Paid Button */}
                  {b.balanceAmount > 0 && (
                    <button
                      onClick={() => markBalancePaid(b.id)}
                      className="px-2.5 py-1 rounded-xl bg-orange-50 hover:bg-orange-100 text-[#ff6813] border border-orange-200 text-[11px] font-bold transition-colors"
                    >
                      Collect ₹{b.balanceAmount}
                    </button>
                  )}
                </div>

              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
};
