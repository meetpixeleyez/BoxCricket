"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { Ground } from '@/types';
import { 
  Star, 
  Calendar
} from 'lucide-react';
import { SlotPickerModal } from './SlotPickerModal';
import { BookingCheckoutModal } from './BookingCheckoutModal';
import { getGroundCurrentMinPricing } from '@/lib/slotPricing';

interface GroundCardProps {
  ground: Ground;
}

export const GroundCard: React.FC<GroundCardProps> = ({ ground }) => {
  const [showSlotPicker, setShowSlotPicker] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [bookingDetails, setBookingDetails] = useState<any>(null);

  const currentPricing = getGroundCurrentMinPricing(ground);
  const minPrice = currentPricing.price;
  const primaryImage = ground.images?.[0] || '';

  const handleConfirmSlot = (details: any) => {
    setBookingDetails(details);
    setShowSlotPicker(false);
    setShowCheckout(true);
  };

  return (
    <>
      <div className="rounded-3xl bg-white border border-slate-200 overflow-hidden shadow-sm flex flex-col group">
        
        {/* Image & Badges */}
        <div className="relative h-44 w-full overflow-hidden bg-slate-900">
          {primaryImage ? (
            <img
              src={primaryImage}
              alt={ground.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 flex flex-col items-center justify-center text-emerald-200/80">
              <span className="text-3xl mb-1">🏏</span>
              <span className="text-[11px] font-bold uppercase tracking-wider">No Turf Photo</span>
            </div>
          )}

          {/* Rating Badge (only shown once ground has reviews) */}
          {ground.totalReviews > 0 && (
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md text-slate-900 font-extrabold text-xs flex items-center space-x-1 shadow-md">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>{ground.avgRating}</span>
              <span className="text-slate-400 font-normal">({ground.totalReviews})</span>
            </div>
          )}

          {/* Area Tag */}
          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white font-bold text-xs shadow-md">
            {ground.area}
          </div>

          {/* Status Badge */}
          <div className="absolute bottom-3 left-3 px-2.5 py-0.5 rounded-full backdrop-blur-md font-bold text-[11px] flex items-center space-x-1.5 border bg-emerald-950/80 text-emerald-300 border-emerald-500/30">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Open for play</span>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between">
              <div>
                <Link href={`/ground/${ground.id}`}>
                  <h3 className="text-base font-black text-slate-900 hover:text-emerald-700 transition-colors">
                    {ground.name}
                  </h3>
                </Link>
                <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                  {ground.addressLine}
                </p>
              </div>
              <div className="text-right">
                <span className="text-base font-black text-emerald-800">
                  {minPrice > 0 ? (
                    <>₹{minPrice}<span className="text-[10px] font-normal text-slate-400">/hr</span></>
                  ) : (
                    <span className="text-xs font-bold text-slate-500">Rates TBD</span>
                  )}
                </span>
                {minPrice > 0 && (
                  <div className="mt-0.5">
                    <span className="inline-block text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100/80 text-emerald-800">
                      {currentPricing.rateType === 'WEEKEND'
                        ? 'Now: Weekend'
                        : currentPricing.rateType === 'NIGHT'
                        ? 'Now: Night'
                        : 'Now: Day'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Dynamic Tags from registered boxes & amenities */}
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {Array.from(new Set(ground.boxes.map((b) => b.type))).map((type) => (
                <span key={type} className="px-2.5 py-1 rounded-lg bg-slate-100 text-[10px] font-bold text-slate-700">
                  {type === 'THREE_SIXTY' ? '360° Net' : type === 'CLOSED' ? 'Covered Roof' : 'Open Box'}
                </span>
              ))}
              {ground.amenities.slice(0, 2).map((amenity) => (
                <span key={amenity} className="px-2.5 py-1 rounded-lg bg-slate-100 text-[10px] font-bold text-slate-700">
                  {amenity}
                </span>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <Link
              href={`/ground/${ground.id}`}
              className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs text-center transition-colors"
            >
              View Details
            </Link>

            <button
              onClick={() => setShowSlotPicker(true)}
              className="py-2.5 rounded-xl bg-[#065f46] hover:bg-[#047857] text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors shadow-sm"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Book Slot</span>
            </button>
          </div>

        </div>

      </div>

      {/* Slot Picker Modal */}
      {showSlotPicker && (
        <SlotPickerModal
          isOpen={showSlotPicker}
          ground={ground}
          box={ground.boxes[0]}
          onClose={() => setShowSlotPicker(false)}
          onConfirm={handleConfirmSlot}
        />
      )}

      {/* Checkout Modal */}
      {showCheckout && bookingDetails && (
        <BookingCheckoutModal
          isOpen={showCheckout}
          ground={ground}
          box={ground.boxes[0]}
          bookingDetails={bookingDetails}
          onClose={() => setShowCheckout(false)}
        />
      )}
    </>
  );
};
