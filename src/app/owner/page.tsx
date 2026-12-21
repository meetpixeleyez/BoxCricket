"use client";

import React, { useState, useEffect, useRef, Suspense } from 'react';
import QRCode from 'qrcode';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp } from '@/context/AppContext';
import { 
  ArrowLeft, 
  ArrowRight, 
  Check, 
  CheckCircle2, 
  Edit3, 
  Phone, 
  MessageSquare, 
  Sun, 
  Zap, 
  Calendar, 
  Sparkles,
  Plus,
  Trash2,
  MapPin,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sliders,
  AlertCircle,
  Eye,
  Search,
  X,
  Upload,
  Loader2,
  ShieldCheck,
  QrCode
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { TurfType, Ground, Box, RefundTier } from '@/types';
import { AMENITY_OPTIONS, normalizeAmenity } from '@/lib/constants';
import { getCurrentBoxPrice, getGroundCurrentMinPrice } from '@/lib/slotPricing';
import { OwnerDashboardView } from '@/components/owner/OwnerDashboardView';
import { OwnerSlotManagerView } from '@/components/owner/OwnerSlotManagerView';
import { OwnerBookingsView } from '@/components/owner/OwnerBookingsView';
import { OfflineBookingModal } from '@/components/owner/OfflineBookingModal';

// Extract strictly 10 digits from any raw phone string
const extract10Digits = (phoneStr?: string): string => {
  if (!phoneStr) return '';
  const digits = phoneStr.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(-10);
};

// Format 24-hour time string ("06:00", "14:30", "02:00") into 12-hour AM/PM format ("06:00 AM", "02:30 PM", "02:00 AM")
const formatTimeWithAMPM = (timeStr?: string): string => {
  if (!timeStr) return '';
  const clean = timeStr.trim();
  const parts = clean.split(':');
  if (parts.length < 2) return timeStr;
  
  let hours = parseInt(parts[0], 10);
  const minutes = parts[1] || '00';
  if (isNaN(hours)) return timeStr;
  
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  
  const paddedHours = hours < 10 ? `0${hours}` : `${hours}`;
  return `${paddedHours}:${minutes} ${ampm}`;
};

// Format full operating schedule with AM/PM and next-day awareness
const formatOperatingHours = (open: string, close: string): string => {
  const formattedOpen = formatTimeWithAMPM(open);
  const formattedClose = formatTimeWithAMPM(close);
  
  const openHour = parseInt(open.split(':')[0] || '0', 10);
  const closeHour = parseInt(close.split(':')[0] || '0', 10);
  const isPastMidnight = closeHour < openHour;
  
  if (isPastMidnight) {
    return `${formattedOpen} to ${formattedClose} (Next Day • Daily)`;
  }
  return `${formattedOpen} to ${formattedClose} (Daily)`;
};

// Preset refund policy templates for box cricket owners
const REFUND_PRESETS: {
  id: string;
  name: string;
  guj: string;
  badge: string;
  description: string;
  tiers: RefundTier[];
}[] = [
  {
    id: 'standard',
    name: 'Balanced Standard',
    guj: 'સામાન્ય (ભલામણ કરેલ)',
    badge: '⭐ Recommended',
    description: '12h+ (30% refund) • 3-12h (20%) • 1-3h (10%) • <1h (0%)',
    tiers: [
      { hoursBefore: 12, refundPercent: 30 },
      { hoursBefore: 3, refundPercent: 20 },
      { hoursBefore: 1, refundPercent: 10 },
      { hoursBefore: 0, refundPercent: 0 }
    ]
  },
  {
    id: 'flexible',
    name: 'Player Friendly',
    guj: 'ખેલાડી-મૈત્રીપૂર્ણ',
    badge: 'High Trust',
    description: '12h+ (100% full refund) • 4-12h (50%) • <4h (0%)',
    tiers: [
      { hoursBefore: 12, refundPercent: 100 },
      { hoursBefore: 4, refundPercent: 50 },
      { hoursBefore: 0, refundPercent: 0 }
    ]
  },
  {
    id: 'strict',
    name: 'Strict / High-Demand',
    guj: 'કડક નિયમ (ઓછું રિફંડ)',
    badge: 'Prime Slots',
    description: '24h+ (50% refund) • <24h (0% No Refund)',
    tiers: [
      { hoursBefore: 24, refundPercent: 50 },
      { hoursBefore: 0, refundPercent: 0 }
    ]
  },
  {
    id: 'no_refund',
    name: 'Non-Refundable',
    guj: 'રિફંડ નહીં (નોન-રિફંડેબલ)',
    badge: 'Zero Risk',
    description: 'Booking advance is 100% non-refundable upon cancellation',
    tiers: [
      { hoursBefore: 0, refundPercent: 0 }
    ]
  }
];

interface PitchFormState {
  id: string;
  name: string;
  type: TurfType;
  widthFt: string;
  lengthFt: string;
  squadFormat: '6v6' | '7v7' | '8v8';
  dayRate: string;
  dayStartTime?: string;
  dayEndTime?: string;
  primeRate: string;
  nightStartTime?: string;
  nightEndTime?: string;
  weekendRate: string;
  weekendStartTime?: string;
  weekendEndTime?: string;
  slotDuration: '60' | '90' | '120';
  images: string[];
}

function OwnerGroundRegistrationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    currentUser,
    isAuthenticated,
    availableRoles,
    switchRole,
    grounds,
    addGround,
    updateGround,
    localities,
    addLocality,
    setHasUnsavedOwnerDraft,
    pendingNavHref,
    requestProtectedNavigation,
    clearPendingNavHref,
  } = useApp();

  // Match all grounds owned by authenticated ownerId, with active ground selection
  const ownerGrounds = currentUser?.id
    ? grounds.filter((g) => g.ownerId === currentUser.id)
    : [];
  const [selectedGroundId, setSelectedGroundId] = useState<string | null>(null);
  const existingGround =
    ownerGrounds.find((g) => g.id === selectedGroundId) || ownerGrounds[0];

  // Tab State: directly driven by URL searchParams (Single Source of Truth)
  const tabParam = (searchParams.get('tab') as 'dashboard' | 'slots' | 'bookings' | 'turf') || 'dashboard';
  const activeTab = ['dashboard', 'slots', 'bookings', 'turf'].includes(tabParam) ? tabParam : 'dashboard';

  const handleNavigateTab = (tab: 'dashboard' | 'slots' | 'bookings' | 'turf') => {
    router.push(`/owner?tab=${tab}`);
  };

  // Modal State for Offline Booking & Slot Lock
  const [isOfflineModalOpen, setIsOfflineModalOpen] = useState(false);
  const [offlineModalMode, setOfflineModalMode] = useState<'BOOKING' | 'LOCK'>('BOOKING');
  const [offlineModalSlotInfo, setOfflineModalSlotInfo] = useState<{
    box: Box;
    date: string;
    startTime: string;
    endTime: string;
  } | null>(null);

  const handleOpenOfflineModal = (mode: 'BOOKING' | 'LOCK') => {
    setOfflineModalMode(mode);
    setOfflineModalSlotInfo(null);
    setIsOfflineModalOpen(true);
  };

  const handleOpenOfflineModalWithSlot = (box: Box, date: string, startTime: string, endTime: string, mode: 'BOOKING' | 'LOCK') => {
    setOfflineModalMode(mode);
    setOfflineModalSlotInfo({ box, date, startTime, endTime });
    setIsOfflineModalOpen(true);
  };

  // Page View Mode: 'OVERVIEW' (Manage Dashboard) vs 'WIZARD' (5-Step Form)
  const [viewMode, setViewMode] = useState<'OVERVIEW' | 'WIZARD'>('OVERVIEW');

  // When user switches tabs from bottom navigation (e.g. Dashboard, Slots, Bookings, My Turf), always exit wizard to show the requested tab
  useEffect(() => {
    setViewMode('OVERVIEW');
  }, [tabParam]);

  const [currentStep, setCurrentStep] = useState<number>(1);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState<number>(1);
  const [isEditingExisting, setIsEditingExisting] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isSwitchingRole, setIsSwitchingRole] = useState<boolean>(false);
  const [showLeaveConfirmModal, setShowLeaveConfirmModal] = useState<boolean>(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [step5Error, setStep5Error] = useState<string | null>(null);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  // Pitch Delete Confirmation Modal State
  const [pitchIndexToDelete, setPitchIndexToDelete] = useState<number | null>(null);
  const [deleteWarningToast, setDeleteWarningToast] = useState<string | null>(null);

  // Global Locality Catalog Search & Add state
  const [isLocalityDropdownOpen, setIsLocalityDropdownOpen] = useState(false);
  const localityDropdownRef = useRef<HTMLDivElement>(null);
  const [localitySearch, setLocalitySearch] = useState('');

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (localityDropdownRef.current && !localityDropdownRef.current.contains(event.target as Node)) {
        setIsLocalityDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredLocalities = localities.filter((loc) =>
    loc.toLowerCase().includes(localitySearch.trim().toLowerCase())
  );

  const handleAddNewLocality = (nameToAdd?: string) => {
    const targetName = (nameToAdd || localitySearch).trim();
    if (!targetName) return;

    const result = addLocality(targetName);
    setArea(result.name);

    setLocalitySearch('');
    setIsLocalityDropdownOpen(false);
    clearFieldError('area');
  };

  // ----------------------------------------------------
  // FORM STATES (5 STEPS)
  // ----------------------------------------------------
  
  // Step 1: Ground Basic Info
  const [groundName, setGroundName] = useState('');
  const [groundDescription, setGroundDescription] = useState('');
  const [groundPhone, setGroundPhone] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [area, setArea] = useState('');
  const [city, setCity] = useState('');
  const [groundState, setGroundState] = useState('');
  const [openTime, setOpenTime] = useState('06:00');
  const [closeTime, setCloseTime] = useState('02:00');

  // Google Maps Location URL (Strict / Required)
  const [mapUrl, setMapUrl] = useState<string>('');

  // Step 2: Pitches & Hourly Rates (Multiple Pitches supported)
  const [pitches, setPitches] = useState<PitchFormState[]>([
    {
      id: 'pitch_1',
      name: 'Box 1',
      type: 'THREE_SIXTY',
      widthFt: '45',
      lengthFt: '75',
      squadFormat: '7v7',
      dayRate: '700',
      primeRate: '900',
      weekendRate: '1000',
      slotDuration: '60',
      images: []
    }
  ]);
  const [activePitchIndex, setActivePitchIndex] = useState<number>(0);

  // Pitch Tabs Horizontal Scroll & Auto-focus
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkTabScroll = () => {
    const el = tabsContainerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 6);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 6);
  };

  useEffect(() => {
    checkTabScroll();
    const el = tabsContainerRef.current;
    if (!el) return;
    el.addEventListener('scroll', checkTabScroll, { passive: true });
    window.addEventListener('resize', checkTabScroll);
    return () => {
      el.removeEventListener('scroll', checkTabScroll);
      window.removeEventListener('resize', checkTabScroll);
    };
  }, [pitches.length]);

  // Auto-scroll active tab into view whenever activePitchIndex or pitches change
  useEffect(() => {
    const el = tabsContainerRef.current;
    if (!el) return;
    const activeTab = el.querySelector(`[data-tab-index="${activePitchIndex}"]`) as HTMLElement;
    if (activeTab) {
      activeTab.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    const timer = setTimeout(checkTabScroll, 350);
    return () => clearTimeout(timer);
  }, [activePitchIndex, pitches.length]);

  const scrollTabs = (direction: 'left' | 'right') => {
    const el = tabsContainerRef.current;
    if (!el) return;
    const amount = direction === 'left' ? -180 : 180;
    el.scrollBy({ left: amount, behavior: 'smooth' });
    setTimeout(checkTabScroll, 250);
  };

  // Step 3: Facilities & Amenities (start empty — owner selects what exists)
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);

  // Step 4: Photos & Gallery
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);
  const sessionUploadedUrlsRef = useRef<Set<string>>(new Set());
  const [previewPhotoIndex, setPreviewPhotoIndex] = useState<number | null>(null);

  // Step 5: Advance UPI Collection & Payout Settings
  const [requireAdvance, setRequireAdvance] = useState(true);
  const [advanceType, setAdvanceType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [advancePercent, setAdvancePercent] = useState('30');
  const [upiId, setUpiId] = useState('');
  const [upiName, setUpiName] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [isUploadingQr, setIsUploadingQr] = useState(false);
  const [qrUploadError, setQrUploadError] = useState<string | null>(null);
  const qrFileInputRef = useRef<HTMLInputElement>(null);
  const [refundTiers, setRefundTiers] = useState<RefundTier[]>([
    { hoursBefore: 12, refundPercent: 30 },
    { hoursBefore: 3, refundPercent: 20 },
    { hoursBefore: 1, refundPercent: 10 },
    { hoursBefore: 0, refundPercent: 0 }
  ]);
  const [isRefundPolicyEnabled, setIsRefundPolicyEnabled] = useState<boolean>(true);
  const [showCustomRefundEditor, setShowCustomRefundEditor] = useState(false);

  // Snapshot of the form when the wizard was opened (for accurate dirty-state detection)
  const initialSnapshotRef = useRef<string>('');

  const buildWizardSnapshot = (data: {
    groundName: string;
    groundDescription: string;
    groundPhone: string;
    addressLine: string;
    area: string;
    city: string;
    groundState: string;
    mapUrl: string;
    openTime: string;
    closeTime: string;
    pitches: PitchFormState[];
    selectedAmenities: string[];
    galleryImages: string[];
    requireAdvance: boolean;
    advanceType: 'PERCENT' | 'FIXED';
    advancePercent: string;
    upiId: string;
    upiName: string;
    qrImageUrl: string;
    refundTiers: RefundTier[];
    isRefundPolicyEnabled: boolean;
  }) => JSON.stringify(data);

  const getCurrentWizardSnapshot = () =>
    buildWizardSnapshot({
      groundName,
      groundDescription,
      groundPhone,
      addressLine,
      area,
      city,
      groundState,
      mapUrl,
      openTime,
      closeTime,
      pitches,
      selectedAmenities,
      galleryImages,
      requireAdvance,
      advanceType,
      advancePercent,
      upiId,
      upiName,
      qrImageUrl,
      refundTiers,
      isRefundPolicyEnabled,
    });

  // Load existing ground data into form when entering edit mode
  const populateFormWithGround = (g: Ground) => {
    const nextName = g.name;
    const nextDesc = g.description || '';
    const nextPhone = extract10Digits(g.phone);
    const nextAddr = g.addressLine;
    const nextArea = g.area;
    const nextCity = g.city || '';
    const nextState = g.state || '';
    const nextMapUrl = g.mapUrl || '';
    const nextAmenities = Array.from(new Set((g.amenities || []).map(normalizeAmenity).filter(Boolean)));
    const nextGallery = g.images && g.images.length > 0 ? g.images : [];

    setGroundName(nextName);
    setGroundDescription(nextDesc);
    setGroundPhone(nextPhone);
    setAddressLine(nextAddr);
    setArea(nextArea);
    setCity(nextCity);
    setGroundState(nextState);
    setMapUrl(nextMapUrl);
    setSelectedAmenities(nextAmenities);
    setGalleryImages(nextGallery);

    const activeBoxes = (g.boxes || []).filter((b) => b.isActive !== false);
    let nextPitches: PitchFormState[] = pitches;
    let nextOpenTime = openTime;
    let nextCloseTime = closeTime;

    if (activeBoxes.length > 0) {
      nextPitches = activeBoxes.map((b, idx) => {
        const weekdaySchedule = b.schedules?.find((s) => s.dayOfWeek >= 1 && s.dayOfWeek <= 4) || b.schedules?.[0];
        const weekendSchedule = b.schedules?.find((s) => s.dayOfWeek === 0 || s.dayOfWeek === 6) || b.schedules?.[0];
        return {
          id: b.id || `pitch_${idx + 1}`,
          name: b.name,
          type: b.type,
          widthFt: b.widthFt.toString(),
          lengthFt: (b.heightFt || 75).toString(),
          squadFormat: b.maxPlayers <= 12 ? '6v6' : b.maxPlayers >= 16 ? '8v8' : '7v7',
          dayRate: (weekdaySchedule?.dayRate ?? weekdaySchedule?.pricePerHour ?? b.basePrice ?? 900).toString(),
          dayStartTime: weekdaySchedule?.dayStartTime || '06:00',
          dayEndTime: weekdaySchedule?.dayEndTime || '18:00',
          primeRate: (weekdaySchedule?.nightRate ?? b.basePrice ?? 900).toString(),
          nightStartTime: weekdaySchedule?.nightStartTime || '18:00',
          nightEndTime: weekdaySchedule?.nightEndTime || weekdaySchedule?.closeTime || '02:00',
          weekendRate: (weekendSchedule?.weekendRate ?? weekendSchedule?.pricePerHour ?? b.basePrice ?? 900).toString(),
          weekendStartTime: weekendSchedule?.weekendStartTime || weekdaySchedule?.openTime || '06:00',
          weekendEndTime: weekendSchedule?.weekendEndTime || weekdaySchedule?.closeTime || '02:00',
          slotDuration: '60',
          images: b.images && b.images.length > 0 ? b.images : [],
        };
      });
      setPitches(nextPitches);
      setActivePitchIndex(0);
      if (activeBoxes[0]?.schedules?.[0]) {
        nextOpenTime = activeBoxes[0].schedules[0].openTime || '06:00';
        nextCloseTime = activeBoxes[0].schedules[0].closeTime || '02:00';
        setOpenTime(nextOpenTime);
        setCloseTime(nextCloseTime);
      }
    }

    const nextReqAdv = g.paymentSettings ? g.paymentSettings.advanceEnabled : requireAdvance;
    const nextAdvType: 'PERCENT' | 'FIXED' = g.paymentSettings?.advanceType === 'FIXED' ? 'FIXED' : 'PERCENT';
    const nextAdvPct = g.paymentSettings ? (g.paymentSettings.advanceValue?.toString() || '30') : advancePercent;
    const nextUpiId = g.paymentSettings ? g.paymentSettings.upiId : '';
    const nextUpiName = g.paymentSettings ? (g.paymentSettings.upiName || g.name) : g.name;
    const nextQrImageUrl = g.paymentSettings?.qrImageUrl || '';
    const nextRefundTiers = g.paymentSettings?.refundTiers ? g.paymentSettings.refundTiers : refundTiers;
    const nextRefundEnabled = g.paymentSettings?.refundTiers
      ? g.paymentSettings.refundTiers.some((t) => t.refundPercent > 0)
      : isRefundPolicyEnabled;

    if (g.paymentSettings) {
      setRequireAdvance(nextReqAdv);
      setAdvanceType(nextAdvType);
      setAdvancePercent(nextAdvPct);
      setUpiId(nextUpiId);
      setUpiName(nextUpiName);
      setQrImageUrl(nextQrImageUrl);
      if (g.paymentSettings.refundTiers) {
        setRefundTiers(nextRefundTiers);
        setIsRefundPolicyEnabled(nextRefundEnabled);
      }
    }

    initialSnapshotRef.current = buildWizardSnapshot({
      groundName: nextName,
      groundDescription: nextDesc,
      groundPhone: nextPhone,
      addressLine: nextAddr,
      area: nextArea,
      city: nextCity,
      groundState: nextState,
      mapUrl: nextMapUrl,
      openTime: nextOpenTime,
      closeTime: nextCloseTime,
      pitches: nextPitches,
      selectedAmenities: nextAmenities,
      galleryImages: nextGallery,
      requireAdvance: nextReqAdv,
      advanceType: nextAdvType,
      advancePercent: nextAdvPct,
      upiId: nextUpiId,
      upiName: nextUpiName,
      qrImageUrl: nextQrImageUrl,
      refundTiers: nextRefundTiers,
      isRefundPolicyEnabled: nextRefundEnabled,
    });
  };

  // Pre-load existing ground when in OVERVIEW mode (never overwrite active WIZARD edits)
  useEffect(() => {
    if (existingGround && viewMode === 'OVERVIEW') {
      populateFormWithGround(existingGround);
    }
  }, [existingGround, viewMode]);

  // Active pitch being edited in Step 2
  const activePitch = pitches[activePitchIndex] || pitches[0];

  const updateActivePitch = (updates: Partial<PitchFormState>) => {
    setPitches((prev) =>
      prev.map((p, idx) => (idx === activePitchIndex ? { ...p, ...updates } : p))
    );
  };

  // Add another pitch in Step 2 with continuous numbering
  const handleAddNewPitch = () => {
    const nextNumber = pitches.length + 1;
    const newP: PitchFormState = {
      id: `pitch_${Date.now()}`,
      name: `Box ${nextNumber}`,
      type: 'THREE_SIXTY',
      widthFt: '45',
      lengthFt: '75',
      squadFormat: '7v7',
      dayRate: '700',
      primeRate: '900',
      weekendRate: '1000',
      slotDuration: '60',
      images: []
    };
    setPitches((prev) => [...prev, newP]);
    setActivePitchIndex(pitches.length);
  };

  // Delete / Remove pitch in Step 2 - Opens custom confirmation modal
  const handleRemovePitch = (indexToRemove: number) => {
    if (pitches.length <= 1) {
      setDeleteWarningToast("At least 1 box / pitch is required for your ground registration.");
      setTimeout(() => setDeleteWarningToast(null), 3000);
      return;
    }
    setPitchIndexToDelete(indexToRemove);
  };

  // Confirmed Delete execution from the Custom Modal
  const handleConfirmDeletePitch = () => {
    if (pitchIndexToDelete === null) return;
    const indexToRemove = pitchIndexToDelete;
    const removedName = pitches[indexToRemove]?.name || `Pitch #${indexToRemove + 1}`;

    setPitches((prev) => prev.filter((_, idx) => idx !== indexToRemove));

    // Adjust active index
    setActivePitchIndex((prev) => {
      if (indexToRemove === prev) {
        return Math.max(0, prev - 1);
      }
      if (indexToRemove < prev) {
        return prev - 1;
      }
      return prev;
    });

    setPitchIndexToDelete(null);
    setSaveSuccessMessage(`"${removedName}" removed successfully! 🗑️`);
    setTimeout(() => setSaveSuccessMessage(null), 3000);
  };

  // Toggle Amenity
  const toggleAmenity = (name: string) => {
    const canonical = normalizeAmenity(name);
    setSelectedAmenities((prev) => {
      const normalizedList = prev.map(normalizeAmenity);
      if (normalizedList.includes(canonical)) {
        return normalizedList.filter((a) => a !== canonical && a !== name);
      } else {
        return Array.from(new Set(normalizedList.concat(canonical)));
      }
    });
  };

  // Photo File Upload Handler with Canvas Downscaling & Max Limit (Max 12 Photos)
  const MAX_PHOTOS = 12;

  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Failed to read image file "${file.name}".`));
      reader.onload = (event) => {
        const img = new window.Image();
        img.onerror = () => reject(new Error(`Unsupported or corrupted image "${file.name}".`));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const maxDim = 1200;

          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.82));
          } else {
            resolve(event.target?.result as string);
          }
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const cleanupUnsavedSessionUploads = (urls?: string[]) => {
    const targets = urls
      ? urls.filter((u) => sessionUploadedUrlsRef.current.has(u))
      : Array.from(sessionUploadedUrlsRef.current);

    if (targets.length === 0) return;
    targets.forEach((u) => sessionUploadedUrlsRef.current.delete(u));

    fetch('/api/upload', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: targets }),
    }).catch((err) => console.error('Failed to cleanup unsaved Cloudinary images:', err));
  };

  const processFiles = async (fileList: FileList | File[]) => {
    const allFiles = Array.from(fileList);
    if (allFiles.length === 0) return;

    const rawFiles = allFiles.filter(
      (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name)
    );
    if (rawFiles.length === 0) {
      setPhotoUploadError('Only image files (JPG, PNG, WebP) are supported.');
      return;
    }

    if (galleryImages.length >= MAX_PHOTOS) {
      setDeleteWarningToast(`Maximum ${MAX_PHOTOS} photos allowed.`);
      setTimeout(() => setDeleteWarningToast(null), 3000);
      return;
    }

    const availableSlots = MAX_PHOTOS - galleryImages.length;
    const filesToProcess = rawFiles.slice(0, availableSlots);

    setIsUploadingPhotos(true);
    setPhotoUploadError(null);
    const uploadedUrls: string[] = [];

    try {
      const compressed = await Promise.all(filesToProcess.map(compressImage));

      for (const dataUrl of compressed) {
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success || !data.url) {
          throw new Error(data?.message || 'Failed to upload photo to Cloudinary.');
        }
        sessionUploadedUrlsRef.current.add(data.url);
        uploadedUrls.push(data.url);
      }

      if (rawFiles.length > availableSlots) {
        setDeleteWarningToast(`Uploaded ${availableSlots} photos (maximum ${MAX_PHOTOS} limit reached).`);
        setTimeout(() => setDeleteWarningToast(null), 3500);
      }
    } catch (err: any) {
      setPhotoUploadError(err?.message || 'Photo upload failed. Please try again.');
    } finally {
      if (uploadedUrls.length > 0) {
        setGalleryImages((prev) => [...prev, ...uploadedUrls]);
      }
      setIsUploadingPhotos(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      processFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingPhoto(false);
    if (e.dataTransfer.files) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleSetCoverPhoto = (index: number) => {
    if (index === 0) return;
    setGalleryImages((prev) => {
      const selected = prev[index];
      const rest = prev.filter((_, i) => i !== index);
      return [selected, ...rest];
    });
    setSaveSuccessMessage("Cover photo updated! 🌟");
    setTimeout(() => setSaveSuccessMessage(null), 2500);
  };

  // Keyboard navigation for image preview lightbox
  useEffect(() => {
    if (previewPhotoIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewPhotoIndex(null);
      } else if (e.key === 'ArrowLeft') {
        setPreviewPhotoIndex((prev) =>
          prev !== null && prev > 0 ? prev - 1 : galleryImages.length - 1
        );
      } else if (e.key === 'ArrowRight') {
        setPreviewPhotoIndex((prev) =>
          prev !== null && prev < galleryImages.length - 1 ? prev + 1 : 0
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewPhotoIndex, galleryImages.length]);

  const handleWizardQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setQrUploadError(null);
    const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
    if (!isImage) {
      setQrUploadError('Only image files (JPG, PNG, WebP) are supported for QR upload.');
      return;
    }

    setIsUploadingQr(true);
    try {
      const dataUrl = await compressImage(file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data.url) {
        throw new Error(data?.message || 'Failed to upload QR image.');
      }
      if (qrImageUrl) {
        cleanupUnsavedSessionUploads([qrImageUrl]);
      }
      sessionUploadedUrlsRef.current.add(data.url);
      setQrImageUrl(data.url);
    } catch (err: any) {
      setQrUploadError(err?.message || 'QR upload failed. Please try again.');
    } finally {
      setIsUploadingQr(false);
    }
  };

  const handleRemoveWizardQr = () => {
    if (qrImageUrl) {
      cleanupUnsavedSessionUploads([qrImageUrl]);
    }
    setQrImageUrl('');
    setQrUploadError(null);
  };

  const handleRemovePhoto = (indexToRemove: number) => {
    const targetUrl = galleryImages[indexToRemove];
    setGalleryImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    if (targetUrl) {
      cleanupUnsavedSessionUploads([targetUrl]);
    }
  };

  const getActiveRefundPresetId = (currentTiers: RefundTier[]): string => {
    for (const preset of REFUND_PRESETS) {
      if (preset.tiers.length === currentTiers.length) {
        const match = preset.tiers.every((t, i) => 
          t.hoursBefore === currentTiers[i]?.hoursBefore && t.refundPercent === currentTiers[i]?.refundPercent
        );
        if (match) return preset.id;
      }
    }
    return 'custom';
  };

  const handleApplyRefundPreset = (presetTiers: RefundTier[]) => {
    setRefundTiers(presetTiers);
  };

  const handleAddRefundTier = () => {
    const existingHours = new Set(refundTiers.map(t => t.hoursBefore));
    const candidateHours = [24, 18, 12, 8, 6, 4, 3, 2, 1];
    const newHour = candidateHours.find(h => !existingHours.has(h)) || 6;
    const updated = [...refundTiers, { hoursBefore: newHour, refundPercent: 20 }].sort((a, b) => b.hoursBefore - a.hoursBefore);
    setRefundTiers(updated);
    setShowCustomRefundEditor(true);
  };

  const handleUpdateTierHours = (index: number, hours: number) => {
    const updated = refundTiers.map((t, i) => i === index ? { ...t, hoursBefore: hours } : t);
    updated.sort((a, b) => b.hoursBefore - a.hoursBefore);
    setRefundTiers(updated);
  };

  const handleUpdateTierPercent = (index: number, percent: number) => {
    const updated = refundTiers.map((t, i) => i === index ? { ...t, refundPercent: percent } : t);
    setRefundTiers(updated);
  };

  const handleRemoveRefundTier = (index: number) => {
    if (refundTiers.length <= 1) return;
    const updated = refundTiers.filter((_, i) => i !== index);
    setRefundTiers(updated);
  };

  const activeRefundPreset = getActiveRefundPresetId(refundTiers);

  // ----------------------------------------------------
  // SAVE & PUBLISH HANDLER
  // ----------------------------------------------------
  const handleSaveGround = async (stayOnPage = false) => {
    if (isSaving) return;

    const cleanUpi = (upiId || (isEditingExisting ? existingGround?.paymentSettings?.upiId : '') || '').trim();
    if (!stayOnPage) {
      if (
        !groundName.trim() ||
        extract10Digits(groundPhone).length !== 10 ||
        !mapUrl.trim() ||
        !/^https?:\/\/.+/i.test(mapUrl.trim()) ||
        !addressLine.trim() ||
        !area.trim() ||
        !city.trim() ||
        !groundState.trim() ||
        openTime === closeTime
      ) {
        setStep5Error('Please complete all required Ground Information fields (including a valid Maps URL and operating hours) in Step 1.');
        return;
      }
      if (pitches.length === 0) {
        setStep5Error('Please add at least 1 pitch / box in Step 2 before publishing.');
        return;
      }
      const invalidPitchIdx = pitches.findIndex(
        (p) =>
          !p.name.trim() ||
          !(Number(p.widthFt) > 0) ||
          !(Number(p.lengthFt) > 0) ||
          !(Number(p.dayRate) > 0) ||
          !(Number(p.primeRate) > 0) ||
          !(Number(p.weekendRate) > 0) ||
          (p.dayStartTime || '06:00') === (p.dayEndTime || '18:00') ||
          (p.nightStartTime || '18:00') === (p.nightEndTime || closeTime || '02:00') ||
          (p.weekendStartTime || openTime || '06:00') === (p.weekendEndTime || closeTime || '02:00')
      );
      if (invalidPitchIdx !== -1) {
        setStep5Error(`Please fix dimensions, rates (> 0), or timings for ${pitches[invalidPitchIdx].name || `Box ${invalidPitchIdx + 1}`} in Step 2.`);
        return;
      }
      if (!cleanUpi || !/^[\w.\-_]{2,256}@[a-zA-Z0-9]{2,64}$/.test(cleanUpi)) {
        const msg = 'Please enter a valid UPI ID (e.g. yourname@okicici) before publishing live.';
        setFieldErrors((prev) => ({ ...prev, upiId: msg }));
        setStep5Error(msg);
        document.getElementById('field-upiId')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (requireAdvance) {
        const advNum = Number(advancePercent);
        if (!Number.isFinite(advNum) || advNum <= 0 || (advanceType === 'PERCENT' && advNum > 100)) {
          setStep5Error(
            advanceType === 'PERCENT'
              ? 'Advance percentage must be between 1% and 100%.'
              : 'Fixed advance amount must be greater than ₹0.'
          );
          return;
        }
      }
    }
    setStep5Error(null);
    setIsSaving(true);

    const formattedBoxes: Box[] = pitches.map((p, idx) => {
      const parsedDayRate = Math.round(Number(p.dayRate)) || 700;
      const parsedNightRate = Math.round(Number(p.primeRate)) || 900;
      const parsedWeekendRate = Math.round(Number(p.weekendRate)) || 1000;
      const rateMeta = {
        dayStartTime: p.dayStartTime || '06:00',
        dayEndTime: p.dayEndTime || '18:00',
        dayRate: parsedDayRate,
        nightStartTime: p.nightStartTime || '18:00',
        nightEndTime: p.nightEndTime || closeTime || '02:00',
        nightRate: parsedNightRate,
        weekendStartTime: p.weekendStartTime || openTime || '06:00',
        weekendEndTime: p.weekendEndTime || closeTime || '02:00',
        weekendRate: parsedWeekendRate,
      };
      return {
        id: p.id || `box_${idx + 1}`,
        groundId: (isEditingExisting && existingGround?.id) || 'ground_custom',
        name: p.name,
        type: p.type,
        widthFt: Math.round(Number(p.widthFt)) || 45,
        heightFt: Math.round(Number(p.lengthFt)) || 75,
        maxPlayers: p.squadFormat === '6v6' ? 12 : p.squadFormat === '8v8' ? 16 : 14,
        basePrice: parsedDayRate,
        slotMinutes: 60,
        isActive: true,
        images: p.images || [],
        schedules: [
          { dayOfWeek: 1, openTime, closeTime, pricePerHour: parsedDayRate, ...rateMeta },
          { dayOfWeek: 2, openTime, closeTime, pricePerHour: parsedDayRate, ...rateMeta },
          { dayOfWeek: 3, openTime, closeTime, pricePerHour: parsedDayRate, ...rateMeta },
          { dayOfWeek: 4, openTime, closeTime, pricePerHour: parsedDayRate, ...rateMeta },
          { dayOfWeek: 5, openTime, closeTime, pricePerHour: parsedDayRate, ...rateMeta },
          { dayOfWeek: 6, openTime, closeTime, pricePerHour: parsedWeekendRate, ...rateMeta },
          { dayOfWeek: 0, openTime, closeTime, pricePerHour: parsedWeekendRate, ...rateMeta }
        ]
      };
    });

    const formattedPhone = `+91 ${extract10Digits(groundPhone)}`;
    const payeeName = upiName.trim() || groundName.trim();
    const upiUri = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(payeeName)}&cu=INR`;
    let encodedQrUrl = qrImageUrl.trim();
    if (!encodedQrUrl) {
      try {
        encodedQrUrl = await QRCode.toDataURL(upiUri, { width: 250, margin: 2 });
      } catch {
        encodedQrUrl = '';
      }
    }

    const parsedAdvanceVal = requireAdvance ? Math.round(Number(advancePercent) || 0) : 0;

    const effectiveRefundTiers = isRefundPolicyEnabled
      ? refundTiers
      : [{ hoursBefore: 0, refundPercent: 0 }];

    const groundPayload: Partial<Ground> = {
      name: groundName,
      description: groundDescription,
      phone: formattedPhone,
      addressLine,
      area,
      city: city.trim(),
      state: groundState.trim(),
      mapUrl: mapUrl.trim() || undefined,
      amenities: Array.from(new Set(selectedAmenities.map(normalizeAmenity).filter(Boolean))),
      images: galleryImages,
      boxes: formattedBoxes,
      paymentSettings: {
        ...(isEditingExisting && existingGround?.paymentSettings ? existingGround.paymentSettings : {}),
        upiId: cleanUpi,
        upiName: payeeName,
        qrImageUrl: encodedQrUrl,
        advanceEnabled: requireAdvance && parsedAdvanceVal > 0,
        advanceType,
        advanceValue: parsedAdvanceVal,
        refundTiers: effectiveRefundTiers,
      }
    };

    try {
      const result =
        isEditingExisting && existingGround
          ? await updateGround(existingGround.id, groundPayload)
          : await addGround({
              ownerId: currentUser.id,
              ownerName: currentUser.name || 'Ground Owner',
              ownerPhone: currentUser.phone || formattedPhone,
              name: groundName,
              description: groundDescription,
              phone: formattedPhone,
              addressLine,
              area,
              city: city.trim(),
              state: groundState.trim(),
              mapUrl: mapUrl.trim() || undefined,
              amenities: Array.from(new Set(selectedAmenities.map(normalizeAmenity).filter(Boolean))),
              images: galleryImages,
              boxes: formattedBoxes,
              paymentSettings: {
                upiId: cleanUpi,
                upiName: payeeName,
                qrImageUrl: encodedQrUrl,
                advanceEnabled: requireAdvance && parsedAdvanceVal > 0,
                advanceType,
                advanceValue: parsedAdvanceVal,
                refundTiers: effectiveRefundTiers,
              }
            });

      if (!result.success) {
        setStep5Error(result.message || 'Failed to save ground. Please try again.');
        setIsSaving(false);
        return;
      }

      if (result.ground?.id) {
        setSelectedGroundId(result.ground.id);
      }

      if (!(isEditingExisting && existingGround) && typeof window !== 'undefined' && currentUser?.id) {
        localStorage.removeItem(`boxkhel_owner_draft_${currentUser.id}`);
      }

      // Persisted to DB; clear unsaved session upload tracker (server PATCH handles diff cleanup)
      sessionUploadedUrlsRef.current.clear();
      initialSnapshotRef.current = getCurrentWizardSnapshot();
      setHasUnsavedOwnerDraft(false);
      setSaveSuccessMessage(
        isEditingExisting && existingGround
          ? 'Ground details updated successfully!'
          : 'New ground is now live and ready for bookings!'
      );

      setTimeout(() => {
        setSaveSuccessMessage(null);
        setIsSaving(false);
        if (!stayOnPage) {
          setViewMode('OVERVIEW');
        }
      }, 900);
    } catch (err) {
      console.error('Error saving ground:', err);
      setStep5Error('Unexpected error while saving ground. Please try again.');
      setIsSaving(false);
    }
  };

  // Step Progress Meta (5 Steps with Final Review & Onboarding)
  const stepTitles = [
    { num: 1, label: 'Info', title: 'Ground Information', guj: 'ગ્રાઉન્ડની પ્રાથમિક વિગતો', pct: '૦% પૂર્ણ (Step 1 of 5)' },
    { num: 2, label: 'Pitches', title: 'Ground & Pitch Setup', guj: 'ગ્રાઉન્ડ અને પીચ વિગતો', pct: '૨૦% પૂર્ણ (Step 2 of 5)' },
    { num: 3, label: 'Facility', title: 'Facility & Amenities', guj: 'સુવિધાઓ અને એમેનિટીઝ', pct: '૪૦% પૂર્ણ (Step 3 of 5)' },
    { num: 4, label: 'Photos & Policy', title: 'Photos & Refund Policy', guj: 'ગ્રાઉન્ડના ફોટો અને રદ કરવાની નીતિ', pct: '૬૦% પૂર્ણ (Step 4 of 5)' },
    { num: 5, label: 'Review', title: 'Final Review & Onboarding', guj: 'ચકાસણી અને ગ્રાઉન્ડ રજીસ્ટ્રેશન', pct: '૮૦% પૂર્ણ (Final Review)' },
  ];

  const currentStepMeta = stepTitles[currentStep - 1] || stepTitles[0];

  // =========================================================================
  // VIEW 1: GROUND OVERVIEW / DASHBOARD (PRODUCTION-GRADE MANAGE VIEW)
  // =========================================================================
  const draftStorageKey = currentUser?.id ? `boxkhel_owner_draft_${currentUser.id}` : 'boxkhel_owner_draft';

  const hasUnsavedWizardData = Boolean(
    viewMode === 'WIZARD' &&
      initialSnapshotRef.current !== '' &&
      getCurrentWizardSnapshot() !== initialSnapshotRef.current
  );

  useEffect(() => {
    setHasUnsavedOwnerDraft(hasUnsavedWizardData);
    return () => setHasUnsavedOwnerDraft(false);
  }, [hasUnsavedWizardData, setHasUnsavedOwnerDraft]);

  useEffect(() => {
    if (pendingNavHref) {
      setShowLeaveConfirmModal(true);
    }
  }, [pendingNavHref]);

  useEffect(() => {
    if (!hasUnsavedWizardData) return;
    const currentUrl = window.location.href;
    // Push a guard entry so browser Back button triggers popstate without leaving the wizard
    if (!window.history.state?.ownerWizardGuard) {
      window.history.pushState({ ownerWizardGuard: true }, '', currentUrl);
    }

    const handlePopState = () => {
      window.history.pushState({ ownerWizardGuard: true }, '', currentUrl);
      requestProtectedNavigation('__BROWSER_BACK__');
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const handlePageHide = () => {
      if (sessionUploadedUrlsRef.current.size > 0) {
        const urls = Array.from(sessionUploadedUrlsRef.current);
        sessionUploadedUrlsRef.current.clear();
        fetch('/api/upload', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls }),
          keepalive: true,
        }).catch(() => {});
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [hasUnsavedWizardData, requestProtectedNavigation]);

  const defaultPitchState: PitchFormState = {
    id: 'pitch_1',
    name: 'Box 1',
    type: 'THREE_SIXTY',
    widthFt: '45',
    lengthFt: '75',
    squadFormat: '7v7',
    dayRate: '700',
    primeRate: '900',
    weekendRate: '1000',
    slotDuration: '60',
    images: [],
  };

  const defaultRefundTiers: RefundTier[] = [
    { hoursBefore: 12, refundPercent: 30 },
    { hoursBefore: 3, refundPercent: 20 },
    { hoursBefore: 1, refundPercent: 10 },
    { hoursBefore: 0, refundPercent: 0 },
  ];

  const resetWizardForm = () => {
    const freshPitches = [{ ...defaultPitchState, id: `pitch_${Date.now()}` }];
    const defaultPhone = extract10Digits(currentUser?.phone);
    const existingPayment = ownerGrounds.find((g) => g.paymentSettings?.upiId)?.paymentSettings || ownerGrounds[0]?.paymentSettings;
    const initUpiId = existingPayment?.upiId || '';
    const initUpiName = existingPayment?.upiName || '';
    const initQrImageUrl = existingPayment?.qrImageUrl || '';
    const initReqAdv = existingPayment ? existingPayment.advanceEnabled : true;
    const initAdvType: 'PERCENT' | 'FIXED' = existingPayment?.advanceType === 'FIXED' ? 'FIXED' : 'PERCENT';
    const initAdvPct = existingPayment ? (existingPayment.advanceValue?.toString() || '30') : '30';
    const initRefundTiers = existingPayment?.refundTiers?.length ? existingPayment.refundTiers : defaultRefundTiers;
    const initRefundEnabled = existingPayment?.refundTiers?.length
      ? existingPayment.refundTiers.some((t) => t.refundPercent > 0)
      : true;

    setGroundName('');
    setGroundDescription('');
    setGroundPhone(defaultPhone);
    setMapUrl('');
    setAddressLine('');
    setArea('');
    setCity('');
    setGroundState('');
    setOpenTime('06:00');
    setCloseTime('02:00');
    setPitches(freshPitches);
    setActivePitchIndex(0);
    setSelectedAmenities([]);
    setGalleryImages([]);
    setRequireAdvance(initReqAdv);
    setAdvanceType(initAdvType);
    setAdvancePercent(initAdvPct);
    setUpiId(initUpiId);
    setUpiName(initUpiName);
    setQrImageUrl(initQrImageUrl);
    setQrUploadError(null);
    setRefundTiers(initRefundTiers);
    setIsRefundPolicyEnabled(initRefundEnabled);
    setFieldErrors({});
    setStep2Error(null);
    setStep5Error(null);
    setCurrentStep(1);
    setMaxUnlockedStep(1);

    initialSnapshotRef.current = buildWizardSnapshot({
      groundName: '',
      groundDescription: '',
      groundPhone: defaultPhone,
      addressLine: '',
      area: '',
      city: '',
      groundState: '',
      mapUrl: '',
      openTime: '06:00',
      closeTime: '02:00',
      pitches: freshPitches,
      selectedAmenities: [],
      galleryImages: [],
      requireAdvance: initReqAdv,
      advanceType: initAdvType,
      advancePercent: initAdvPct,
      upiId: initUpiId,
      upiName: initUpiName,
      qrImageUrl: initQrImageUrl,
      refundTiers: initRefundTiers,
      isRefundPolicyEnabled: initRefundEnabled,
    });
  };

  const saveWizardDraft = () => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          groundName,
          groundDescription,
          groundPhone,
          mapUrl,
          addressLine,
          area,
          city,
          groundState,
          openTime,
          closeTime,
          pitches,
          selectedAmenities,
          galleryImages,
          upiId,
          upiName,
          qrImageUrl,
          requireAdvance,
          advanceType,
          advancePercent,
          refundTiers,
          isRefundPolicyEnabled,
          currentStep,
          maxUnlockedStep,
          draftUploadedUrls: Array.from(sessionUploadedUrlsRef.current),
        })
      );
    } catch (e) {}
  };

  const restoreWizardDraft = () => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) {
        resetWizardForm();
        return;
      }
      const d = JSON.parse(raw);
      const nextName = d.groundName || '';
      const nextDesc = d.groundDescription || '';
      const nextPhone = d.groundPhone || '';
      const nextMapUrl = d.mapUrl || '';
      const nextAddr = d.addressLine || '';
      const nextArea = d.area || '';
      const nextCity = d.city || '';
      const nextState = d.groundState || '';
      const nextOpen = d.openTime || '06:00';
      const nextClose = d.closeTime || '02:00';
      const nextPitches = Array.isArray(d.pitches) && d.pitches.length > 0 ? d.pitches : [{ ...defaultPitchState }];
      const nextAmenities = Array.isArray(d.selectedAmenities) ? d.selectedAmenities : [];
      const nextGallery = Array.isArray(d.galleryImages) ? d.galleryImages : [];
      const nextUpiId = d.upiId || '';
      const nextUpiName = d.upiName || '';
      const nextQrImageUrl = d.qrImageUrl || '';
      const nextReqAdv = typeof d.requireAdvance === 'boolean' ? d.requireAdvance : true;
      const nextAdvType: 'PERCENT' | 'FIXED' = d.advanceType === 'FIXED' ? 'FIXED' : 'PERCENT';
      const nextAdvPct = d.advancePercent || '30';
      const nextRefundTiers = Array.isArray(d.refundTiers) ? d.refundTiers : defaultRefundTiers;
      const nextRefundEnabled = typeof d.isRefundPolicyEnabled === 'boolean' ? d.isRefundPolicyEnabled : true;

      setGroundName(nextName);
      setGroundDescription(nextDesc);
      setGroundPhone(nextPhone);
      setMapUrl(nextMapUrl);
      setAddressLine(nextAddr);
      setArea(nextArea);
      setCity(nextCity);
      setGroundState(nextState);
      setOpenTime(nextOpen);
      setCloseTime(nextClose);
      setPitches(nextPitches);
      setSelectedAmenities(nextAmenities);
      setGalleryImages(nextGallery);
      setUpiId(nextUpiId);
      setUpiName(nextUpiName);
      setQrImageUrl(nextQrImageUrl);
      setRequireAdvance(nextReqAdv);
      setAdvanceType(nextAdvType);
      setAdvancePercent(nextAdvPct);
      setRefundTiers(nextRefundTiers);
      setIsRefundPolicyEnabled(nextRefundEnabled);
      setCurrentStep(d.currentStep || 1);
      setMaxUnlockedStep(d.maxUnlockedStep || d.currentStep || 1);
      sessionUploadedUrlsRef.current = new Set(
        Array.isArray(d.draftUploadedUrls) ? d.draftUploadedUrls : []
      );

      // Snapshot matches restored draft so simply opening & backing out without edits doesn't nag
      initialSnapshotRef.current = buildWizardSnapshot({
        groundName: nextName,
        groundDescription: nextDesc,
        groundPhone: nextPhone,
        addressLine: nextAddr,
        area: nextArea,
        city: nextCity,
        groundState: nextState,
        mapUrl: nextMapUrl,
        openTime: nextOpen,
        closeTime: nextClose,
        pitches: nextPitches,
        selectedAmenities: nextAmenities,
        galleryImages: nextGallery,
        requireAdvance: nextReqAdv,
        advanceType: nextAdvType,
        advancePercent: nextAdvPct,
        upiId: nextUpiId,
        upiName: nextUpiName,
        qrImageUrl: nextQrImageUrl,
        refundTiers: nextRefundTiers,
        isRefundPolicyEnabled: nextRefundEnabled,
      });
    } catch (e) {
      resetWizardForm();
    }
  };

  // Auth & Role Guard: Only authenticated OWNER or ADMIN accounts can register/manage grounds
  if (!isAuthenticated) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 pb-28">
        <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-black text-slate-900">Owner Portal Sign In Required</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Sign in with your Box Owner account to register your cricket turf, manage slots, and track bookings.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <Link
              href="/login"
              className="flex-1 py-3 px-4 rounded-2xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold text-center shadow-sm transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/signup?role=OWNER"
              className="flex-1 py-3 px-4 rounded-2xl bg-orange-50 hover:bg-orange-100 text-[#ff6813] border border-orange-200 text-xs font-bold text-center transition-colors"
            >
              Register as Box Owner
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (currentUser.role !== 'OWNER' && currentUser.role !== 'ADMIN') {
    const hasOwnerAccount = availableRoles.includes('OWNER');
    return (
      <div className="max-w-lg mx-auto px-4 py-12 pb-28">
        <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-black text-slate-900">Owner Account Required</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              You are currently signed in as a <span className="font-bold text-slate-700">{currentUser.role}</span>. Switch to your Box Owner account or create one to register a ground.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-2">
            {hasOwnerAccount ? (
              <button
                type="button"
                disabled={isSwitchingRole}
                onClick={async () => {
                  setIsSwitchingRole(true);
                  await switchRole('OWNER');
                  setIsSwitchingRole(false);
                }}
                className="w-full py-3 px-4 rounded-2xl bg-[#065f46] hover:bg-[#047857] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center space-x-2 shadow-sm transition-colors"
              >
                {isSwitchingRole && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Switch to Owner Account</span>
              </button>
            ) : (
              <Link
                href={`/signup?role=OWNER&phone=${encodeURIComponent(extract10Digits(currentUser.phone))}&name=${encodeURIComponent(currentUser.name || '')}`}
                className="w-full py-3 px-4 rounded-2xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold text-center shadow-sm transition-colors"
              >
                Register as Box Owner
              </Link>
            )}
            <Link
              href="/"
              className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold text-center transition-colors"
            >
              Back to Player Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const enterEditWizard = (step: number, pitchIndex = 0) => {
    if (!existingGround) return;
    populateFormWithGround(existingGround);
    setIsEditingExisting(true);
    setActivePitchIndex(pitchIndex);
    setCurrentStep(step);
    setMaxUnlockedStep(5);
    setViewMode('WIZARD');
  };

  if (viewMode === 'OVERVIEW') {
    const startCreateTurf = () => {
      setIsEditingExisting(false);
      restoreWizardDraft();
      setViewMode('WIZARD');
    };

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-5 pb-28 md:pb-10 animate-in fade-in duration-200">
        
        {/* Save success toast */}
        {saveSuccessMessage && (
          <div className="p-3.5 rounded-2xl bg-emerald-700 text-white text-xs font-bold flex items-center justify-between shadow-lg animate-in slide-in-from-top-2">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              <span>{saveSuccessMessage}</span>
            </div>
            <button onClick={() => setSaveSuccessMessage(null)} className="text-emerald-200 hover:text-white">✕</button>
          </div>
        )}

        {/* Multi-Ground Switcher */}
        {ownerGrounds.length > 1 && existingGround && (
          <div className="p-2.5 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-between gap-2 overflow-x-auto">
            <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap pl-1">
              Your Grounds ({ownerGrounds.length}):
            </span>
            <div className="flex items-center gap-1.5">
              {ownerGrounds.map((g) => {
                const isSelected = g.id === existingGround.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroundId(g.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#065f46] text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}


        {/* Tab 1: Dashboard View */}
        {activeTab === 'dashboard' && (
          existingGround ? (
            <OwnerDashboardView
              ground={existingGround}
              onOpenBookingModal={handleOpenOfflineModal}
              onNavigateTab={handleNavigateTab}
            />
          ) : (
            <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200 shadow-sm text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-2xl mx-auto">
                📊
              </div>
              <h2 className="text-base font-black text-slate-900">Owner Dashboard</h2>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                No turf is registered yet. Once you create your turf in My Turf, today&apos;s revenue, live slots, and match schedule will appear here.
              </p>
              <button
                type="button"
                onClick={() => handleNavigateTab('turf')}
                className="px-5 py-2.5 rounded-2xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold shadow-sm transition-colors"
              >
                Go to My Turf
              </button>
            </div>
          )
        )}

        {/* Tab 2: Slot Manager View */}
        {activeTab === 'slots' && (
          existingGround ? (
            <OwnerSlotManagerView
              ground={existingGround}
              onOpenBookingModalWithSlot={handleOpenOfflineModalWithSlot}
            />
          ) : (
            <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200 shadow-sm text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-2xl mx-auto">
                🗓️
              </div>
              <h2 className="text-base font-black text-slate-900">Slot Manager</h2>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                No turf or boxes configured yet. Create your turf first to view and manage live hourly slots.
              </p>
              <button
                type="button"
                onClick={() => handleNavigateTab('turf')}
                className="px-5 py-2.5 rounded-2xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold shadow-sm transition-colors"
              >
                Go to My Turf
              </button>
            </div>
          )
        )}

        {/* Tab 3: Bookings & History View */}
        {activeTab === 'bookings' && (
          existingGround ? (
            <OwnerBookingsView
              ground={existingGround}
              onOpenBookingModal={handleOpenOfflineModal}
            />
          ) : (
            <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200 shadow-sm text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-2xl mx-auto">
                📋
              </div>
              <h2 className="text-base font-black text-slate-900">Bookings &amp; History</h2>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                No bookings yet. Register your turf first to start receiving online and walk-in bookings.
              </p>
              <button
                type="button"
                onClick={() => handleNavigateTab('turf')}
                className="px-5 py-2.5 rounded-2xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold shadow-sm transition-colors"
              >
                Go to My Turf
              </button>
            </div>
          )
        )}

        {/* Tab 4: My Turf & Settings Overview */}
        {activeTab === 'turf' && (
          !existingGround ? (
            <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200 shadow-sm text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-3xl mx-auto">
                🏏
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-black text-slate-900">No Turf Registered Yet</h2>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Create your box cricket turf profile to configure pitches, hourly pricing, photos, and UPI payout settings.
                </p>
              </div>
              <button
                type="button"
                onClick={startCreateTurf}
                className="inline-flex items-center space-x-1.5 px-6 py-3 rounded-2xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-black shadow-md transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Create Turf</span>
              </button>
            </div>
          ) : (
          <div className="space-y-4 animate-in fade-in">
        {/* 1. Ground Live Status Card */}
        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm relative overflow-hidden">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <div className="flex items-center space-x-2 text-[10px] font-bold">
                <span className="px-2.5 py-0.5 rounded-full border flex items-center space-x-1 bg-emerald-50 text-emerald-800 border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Live Ground</span>
                </span>
                <span className="text-slate-400 font-mono">ID: {existingGround.id.slice(0, 8)}</span>
              </div>
              <h2 className="text-base font-black text-slate-900 mt-1">
                {existingGround.name}
              </h2>
              <p className="text-xs text-slate-500 flex items-center space-x-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <span>{existingGround.area}, {existingGround.city} • {existingGround.phone}</span>
              </p>
            </div>

            <button
              onClick={() => enterEditWizard(1)}
              className="p-2.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-[#065f46] font-bold text-xs flex items-center space-x-1 border border-emerald-200 transition-all shadow-sm"
              title="Edit Ground Details"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit</span>
            </button>
          </div>

          {/* Quick Stats Grid */}
          <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100">
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Pitches</div>
              <div className="text-sm font-black text-slate-900 mt-0.5">{existingGround.boxes.length} Boxes</div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Base Rate</div>
              <div className="text-sm font-black text-emerald-700 mt-0.5">₹{getGroundCurrentMinPrice(existingGround)}/hr</div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Advance</div>
              <div className="text-sm font-black text-slate-900 mt-0.5">
                {existingGround.paymentSettings?.advanceEnabled === false ||
                (existingGround.paymentSettings?.advanceValue ?? 30) === 0
                  ? 'Pay at Turf'
                  : existingGround.paymentSettings?.advanceType === 'FIXED'
                  ? `₹${existingGround.paymentSettings?.advanceValue} Fixed`
                  : `${existingGround.paymentSettings?.advanceValue ?? 30}% UPI`}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Quick Edit Section Switchers */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              Manage & Update Ground Sections
            </h3>
            <span className="text-[10px] text-emerald-700 font-bold">5 Sections</span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {[
              { step: 1, title: '1. Basic Information', desc: 'Ground name, phone, address, timings', icon: '📝' },
              { step: 2, title: '2. Box & Pitch Specifications', desc: `${existingGround.boxes.length} Pitches • Dimensions • Hourly rates`, icon: '🏏' },
              { step: 3, title: '3. Amenities & Facilities', desc: `${existingGround.amenities.length} Features active (Lights, Parking, Water)`, icon: '⚡' },
              { step: 4, title: '4. Photos & Policy', desc: `${existingGround.images.length} Photos • Refund policy`, icon: '📷' },
              { step: 5, title: '5. Review & Publish', desc: 'Full ground overview, verification & live publish', icon: '🚀' },
            ].map((sec) => (
              <button
                key={sec.step}
                type="button"
                onClick={() => enterEditWizard(sec.step)}
                className="p-3 rounded-2xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 text-left flex items-center justify-between transition-all group shadow-sm"
              >
                <div className="flex items-center space-x-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center text-sm group-hover:scale-105 transition-transform">
                    {sec.icon}
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 group-hover:text-emerald-800">
                      {sec.title}
                    </h4>
                    <p className="text-[10px] text-slate-500">{sec.desc}</p>
                  </div>
                </div>
                <div className="flex items-center space-x-1 text-slate-400 group-hover:text-emerald-700">
                  <span className="text-[10px] font-bold">Edit</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 4. Active Pitches Overview Grouped by Turf Type Tag */}
        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-1 border-b border-slate-100">
            <div className="flex items-center space-x-2">
              <span className="text-base">🏏</span>
              <div>
                <h3 className="text-xs font-black text-slate-900">Your Configured Pitches</h3>
                <p className="text-[10px] text-slate-400">{existingGround.boxes.length} Pitches across Turf Type Tags</p>
              </div>
            </div>
            <button
              onClick={() => enterEditWizard(2)}
              className="px-2.5 py-1 rounded-xl bg-orange-50 text-[#ff6813] border border-orange-200 text-[10px] font-black flex items-center space-x-1 hover:bg-orange-100 transition-all cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Manage Pitches</span>
            </button>
          </div>

          <div className="space-y-3">
            {(() => {
              const groups: Record<string, { type: TurfType; title: string; icon: string; boxes: Box[] }> = {};
              existingGround.boxes.forEach((b) => {
                const key = b.type || 'THREE_SIXTY';
                if (!groups[key]) {
                  let title = '360° Turf Arena';
                  let icon = '🕸️';
                  if (key === 'OPEN') {
                    title = 'Open Sky Box';
                    icon = '🌤️';
                  } else if (key === 'CLOSED') {
                    title = 'Covered Roof Turf';
                    icon = '🏠';
                  }
                  groups[key] = { type: key, title, icon, boxes: [] };
                }
                groups[key].boxes.push(b);
              });

              return Object.values(groups).map((grp) => (
                <div key={grp.type} className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/60">
                    <div className="flex items-center space-x-1.5 text-xs font-black text-slate-900">
                      <span>{grp.icon}</span>
                      <span>Tag: {grp.title}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {grp.boxes.length} {grp.boxes.length === 1 ? 'Pitch' : 'Pitches'}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {grp.boxes.map((b, idx) => (
                      <div key={b.id || idx} className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                        <div>
                          <div className="flex items-center space-x-1.5">
                            <h4 className="text-xs font-black text-slate-900">{b.name}</h4>
                            <span className="text-[9px] font-mono font-bold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                              {b.widthFt} × {b.heightFt || 75} ft
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Ideal {b.maxPlayers / 2}v{b.maxPlayers / 2} • {b.slotMinutes || 60} min slot
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-xs font-black text-emerald-800">₹{getCurrentBoxPrice(b)}/hr</div>
                          <button
                            onClick={() => {
                              const pIdx = existingGround.boxes.findIndex(bx => bx.id === b.id);
                              enterEditWizard(2, pIdx !== -1 ? pIdx : 0);
                            }}
                            className="text-[10px] text-emerald-700 font-bold hover:underline"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>

        {/* 5. Public View & Action Buttons */}
        <div className="space-y-2 pt-2">
          <Link
            href={`/ground/${existingGround.id}`}
            className="w-full py-3.5 rounded-2xl bg-white border-2 border-emerald-600 text-[#065f46] hover:bg-emerald-50 text-xs font-bold flex items-center justify-center space-x-2 transition-all shadow-sm"
          >
            <Eye className="w-4 h-4" />
            <span>View Public Turf Page (What Players See)</span>
            <ExternalLink className="w-3.5 h-3.5 ml-1" />
          </Link>

          <button
            onClick={() => {
              resetWizardForm();
              setIsEditingExisting(false);
              setViewMode('WIZARD');
            }}
            className="w-full py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors"
          >
            <Plus className="w-4 h-4 text-slate-600" />
            <span>Register Another Ground</span>
          </button>
        </div>

        {/* Surat Support Card */}
        <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 text-slate-700 text-xs flex items-center justify-between">
          <div>
            <div className="font-bold text-slate-900">Need ground setup help in Surat?</div>
            <div className="text-[11px] text-slate-500">Call our Mota Varachha / Adajan team for free setup</div>
          </div>
          <a
            href="tel:+919825012345"
            className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-[11px] font-bold shadow-sm"
          >
            Call Support
          </a>
        </div>
        </div>
        )
        )}

        {/* Offline Booking & Slot Lock Modal */}
        {existingGround && (
          <OfflineBookingModal
            isOpen={isOfflineModalOpen}
            onClose={() => setIsOfflineModalOpen(false)}
            ground={existingGround}
            selectedBox={offlineModalSlotInfo?.box}
            selectedDate={offlineModalSlotInfo?.date}
            selectedStartTime={offlineModalSlotInfo?.startTime}
            selectedEndTime={offlineModalSlotInfo?.endTime}
            defaultMode={offlineModalMode}
          />
        )}

      </div>
    );
  }

  // =========================================================================
  // VIEW 2: 5-STEP GROUND REGISTRATION & EDIT WIZARD
  // =========================================================================
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-5 pb-28 md:pb-10 animate-in fade-in duration-200">
      
      {/* Toast Message */}
      {saveSuccessMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-700 text-white text-xs font-bold flex items-center justify-between shadow-lg animate-in slide-in-from-top-2">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            <span>{saveSuccessMessage}</span>
          </div>
        </div>
      )}

      {/* Top Navigation & Stepper Header */}
      <div className="space-y-2">
        
        {/* Step Counter & Gujarati Progress */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-800">
            <span className="w-5 h-5 rounded-full bg-[#065f46] text-white flex items-center justify-center text-[11px] font-black">
              {currentStep}
            </span>
            <span>Step {currentStep} of {stepTitles.length}</span>
          </div>
          <span className="text-xs font-bold text-[#ff6813]">
            {currentStepMeta.pct}
          </span>
        </div>

        {/* Section Heading & Gujarati Translation */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-black text-slate-900 leading-tight">
              {currentStepMeta.title}
            </h1>
            <p className="text-xs text-slate-400">{currentStepMeta.guj}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (hasUnsavedWizardData) {
                setShowLeaveConfirmModal(true);
                return;
              }
              setViewMode('OVERVIEW');
              if (existingGround) {
                router.push('/owner?tab=dashboard');
              } else {
                router.push('/owner?tab=turf');
              }
            }}
            className="text-[11px] font-bold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-xl transition-colors"
          >
            {existingGround ? 'Exit to Dashboard' : 'Back'}
          </button>
        </div>

        {/* 5 Step Progress Bars (Locked until previous step is completed) */}
        <div className="grid grid-cols-5 gap-1.5 pt-1">
          {stepTitles.map((st) => {
            const isCompleted = currentStep > st.num;
            const isCurrent = currentStep === st.num;
            const isUnlocked = st.num <= maxUnlockedStep;
            return (
              <button
                key={st.num}
                type="button"
                disabled={!isUnlocked}
                onClick={() => {
                  if (isUnlocked) setCurrentStep(st.num);
                }}
                title={isUnlocked ? `Step ${st.num}: ${st.title}` : `Complete Step ${currentStep} first`}
                className={`h-2 rounded-full transition-all ${
                  !isUnlocked
                    ? 'bg-slate-200/70 cursor-not-allowed opacity-60'
                    : isCompleted
                    ? 'bg-emerald-600 cursor-pointer'
                    : isCurrent
                    ? 'bg-[#ff6813] cursor-pointer'
                    : 'bg-slate-300 hover:bg-slate-400 cursor-pointer'
                }`}
              />
            );
          })}
        </div>

        {/* 5 Step Labels (Locked until previous step is completed) */}
        <div className="flex justify-between text-[10px] font-bold select-none pt-0.5">
          {stepTitles.map((st) => {
            const isCompleted = currentStep > st.num;
            const isCurrent = currentStep === st.num;
            const isUnlocked = st.num <= maxUnlockedStep;
            return (
              <button
                key={st.num}
                type="button"
                disabled={!isUnlocked}
                onClick={() => {
                  if (isUnlocked) setCurrentStep(st.num);
                }}
                className={`transition-colors text-left ${
                  !isUnlocked
                    ? 'text-slate-300 cursor-not-allowed'
                    : isCompleted
                    ? 'text-emerald-700 font-bold cursor-pointer'
                    : isCurrent
                    ? 'text-[#ff6813] font-black cursor-pointer'
                    : 'text-slate-500 hover:text-slate-700 cursor-pointer'
                }`}
              >
                {st.num}. {st.label} {isCompleted && '✓'}
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* STEP 1: GROUND BASIC INFO (Only fields for Step 1) */}
      {/* =================================================================== */}
      {currentStep === 1 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-4">
            
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-sm">
                📝
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">Ground & Arena Details</h3>
                <p className="text-[10px] text-slate-400">ગ્રાઉન્ડનું નામ અને સંપર્ક વિગતો</p>
              </div>
            </div>

            {/* Ground Name */}
            <div id="field-groundName">
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Ground / Arena Name * <span className="text-[10px] font-normal text-slate-400">બોક્સ ગ્રાઉન્ડનું નામ</span>
              </label>
              <div className={`flex items-center rounded-2xl border px-3.5 py-2.5 transition-all ${
                fieldErrors.groundName
                  ? 'border-rose-400 ring-2 ring-rose-500/15 bg-rose-50/30'
                  : 'border-slate-200 bg-slate-50 focus-within:border-emerald-600 focus-within:bg-white'
              }`}>
                <input
                  type="text"
                  value={groundName}
                  onChange={(e) => {
                    setGroundName(e.target.value);
                    clearFieldError('groundName');
                  }}
                  placeholder="e.g. Royal Turf & Box Cricket Arena"
                  className="w-full bg-transparent text-xs font-bold text-slate-900 focus:outline-none"
                />
                {groundName.trim() && <Check className="w-4 h-4 text-emerald-600 ml-2" />}
              </div>
              {fieldErrors.groundName && (
                <p className="text-[11px] font-bold text-rose-600 mt-1 px-1">{fieldErrors.groundName}</p>
              )}
            </div>

            {/* Contact Mobile with Fixed +91 and strictly 10 digits */}
            <div id="field-groundPhone">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-900">
                  Booking Contact Phone *
                </label>
                <span className="text-[10px] text-slate-400">બુકિંગ ફોન નંબર</span>
              </div>
              <div className={`flex items-center rounded-2xl border bg-white transition-all overflow-hidden shadow-sm ${
                fieldErrors.groundPhone
                  ? 'border-rose-400 ring-2 ring-rose-500/15'
                  : 'border-slate-200 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/15'
              }`}>
                <div className="pl-3.5 pr-2 text-slate-400 flex items-center">
                  <Phone className="w-4 h-4" />
                </div>
                <div className="py-2.5 px-2.5 font-bold text-xs text-slate-700 select-none bg-slate-100 border-r border-slate-200 flex items-center">
                  +91
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={groundPhone}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setGroundPhone(clean);
                    clearFieldError('groundPhone');
                  }}
                  placeholder="98254 XXXXX"
                  className="w-full bg-transparent py-2.5 px-3 text-slate-900 text-xs font-bold placeholder:text-slate-400 focus:outline-none tracking-wider"
                />
                {groundPhone.length === 10 && (
                  <div className="pr-3 flex items-center text-emerald-600">
                    <Check className="w-4 h-4" />
                  </div>
                )}
              </div>

              {/* Helper text & Counter */}
              <div className="flex items-center justify-between mt-1 px-1">
                <span className={`text-[10px] ${fieldErrors.groundPhone ? 'text-rose-600 font-bold' : 'text-slate-400'}`}>
                  {fieldErrors.groundPhone || (groundPhone.length === 10 ? '✓ Valid 10-digit mobile number' : 'Enter 10-digit mobile number without +91')}
                </span>
                <span className={`text-[10px] font-bold ${groundPhone.length === 10 ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {groundPhone.length}/10 digits
                </span>
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Ground Description & Highlights <span className="text-[10px] font-normal text-slate-400">ટર્ફની ખાસિયત</span>
              </label>
              <textarea
                rows={2}
                value={groundDescription}
                onChange={(e) => setGroundDescription(e.target.value)}
                placeholder="Surat's premier 360° LED floodlit cricket box with high-density synthetic grass..."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
              />
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                GROUND LOCATION & ADDRESS (Map-First Auto-Fill + Manual Edit)
            ══════════════════════════════════════════════════════════════════ */}
            <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
              
              {/* Section Header */}
              <div className="flex items-center space-x-2.5 pb-3 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    Ground Location &amp; Address
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Paste your Google Maps link &amp; fill your city, area, and street address.
                  </p>
                </div>
              </div>

              {/* Google Maps Location URL (Strict / Required) */}
              <div id="field-mapUrl" className="space-y-1">
                <label className="block text-xs font-bold text-slate-900">
                  Google Maps Location Link *
                </label>
                <div className="relative">
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    required
                    value={mapUrl}
                    onChange={(e) => {
                      setMapUrl(e.target.value);
                      clearFieldError('mapUrl');
                    }}
                    placeholder="https://maps.app.goo.gl/... or https://www.google.com/maps/..."
                    className={`w-full rounded-2xl border pl-9 pr-3 py-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none transition-all ${
                      fieldErrors.mapUrl
                        ? 'border-rose-400 ring-2 ring-rose-500/15 bg-rose-50/30'
                        : 'border-slate-200 bg-slate-50/50 focus:border-emerald-600 focus:bg-white'
                    }`}
                  />
                </div>
                {fieldErrors.mapUrl ? (
                  <p className="text-[11px] font-bold text-rose-600 px-1">{fieldErrors.mapUrl}</p>
                ) : (
                  <p className="text-[10px] text-slate-400">
                    Open Google Maps → Share your box location → Copy link &amp; paste here. Players will be redirected directly to this exact spot.
                  </p>
                )}
              </div>

              {/* 2. ESSENTIAL ADDRESS FIELDS (Street Address, Area, City & State) */}
              <div className="space-y-3.5">

                {/* Full Street Address (Textarea) */}
                <div id="field-addressLine">
                  <label className="block text-xs font-bold text-slate-900 mb-1">
                    Street Address &amp; Landmark *
                  </label>
                  <textarea
                    rows={2}
                    value={addressLine}
                    onChange={(e) => {
                      setAddressLine(e.target.value);
                      clearFieldError('addressLine');
                    }}
                    placeholder="e.g. Near Sudama Chowk, Behind Shell Petrol Pump..."
                    className={`w-full rounded-2xl border p-3 text-xs font-medium text-slate-900 focus:outline-none transition-all resize-y min-h-[60px] ${
                      fieldErrors.addressLine
                        ? 'border-rose-400 ring-2 ring-rose-500/15 bg-rose-50/30'
                        : 'border-slate-200 bg-slate-50/50 focus:border-emerald-600 focus:bg-white'
                    }`}
                  />
                  {fieldErrors.addressLine && (
                    <p className="text-[11px] font-bold text-rose-600 mt-1 px-1">{fieldErrors.addressLine}</p>
                  )}
                </div>
                
                {/* Area / Locality Dropdown with Global Catalog */}
                <div id="field-area" className="space-y-1.5" ref={localityDropdownRef}>
                  <label className="block text-xs font-bold text-slate-900">
                    Area / Locality *
                  </label>

                  {/* Main Dropdown Trigger */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsLocalityDropdownOpen(!isLocalityDropdownOpen)}
                      className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                        fieldErrors.area
                          ? 'border-rose-400 ring-2 ring-rose-500/15 bg-rose-50/30'
                          : isLocalityDropdownOpen
                          ? 'border-emerald-600 ring-2 ring-emerald-500/15 bg-white shadow-md'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300 shadow-sm'
                      }`}
                    >
                      <div className="flex items-center space-x-2.5 truncate">
                        <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center text-xs flex-shrink-0">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                        </div>
                        <div className="truncate">
                          {area ? (
                            <div className="text-xs font-bold text-slate-900 flex items-center space-x-1.5 truncate">
                              <span>{area}{city ? `, ${city}` : ''}</span>
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-bold">
                                Selected
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">
                              Select or search area / locality...
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 flex-shrink-0">
                        {area && <Check className="w-4 h-4 text-emerald-600 stroke-[2.5]" />}
                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${isLocalityDropdownOpen ? 'transform rotate-180 text-emerald-600' : ''}`} />
                      </div>
                    </button>

                    {/* Floating Searchable Dropdown Menu */}
                    {isLocalityDropdownOpen && (
                      <div className="absolute top-full left-0 right-0 mt-1.5 bg-white rounded-2xl border border-slate-200 shadow-2xl z-40 overflow-hidden animate-in fade-in duration-150">
                        
                        {/* Search Bar inside Dropdown */}
                        <div className="p-2 border-b border-slate-100 bg-slate-50/70">
                          <div className="flex items-center rounded-xl border border-slate-200 bg-white px-2.5 py-2 focus-within:border-emerald-600 focus-within:ring-1 focus-within:ring-emerald-500/20">
                            <Search className="w-3.5 h-3.5 text-slate-400 mr-2 flex-shrink-0" />
                            <input
                              type="text"
                              autoFocus
                              value={localitySearch}
                              onChange={(e) => setLocalitySearch(e.target.value)}
                              placeholder="Search or type new area..."
                              className="w-full bg-transparent text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
                            />
                            {localitySearch && (
                              <button
                                type="button"
                                onClick={() => setLocalitySearch('')}
                                className="text-slate-400 hover:text-slate-600 text-xs px-1"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Scrollable Localities List */}
                        <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
                          {filteredLocalities.map((loc) => {
                            const isSelected = area.toLowerCase() === loc.toLowerCase();
                            return (
                              <button
                                key={loc}
                                type="button"
                                onClick={() => {
                                  setArea(loc);
                                  setIsLocalityDropdownOpen(false);
                                  setLocalitySearch('');
                                  clearFieldError('area');
                                }}
                                className={`w-full px-3.5 py-2.5 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                                  isSelected 
                                    ? 'bg-emerald-50/80 text-emerald-900 font-bold' 
                                    : 'hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <div className="flex items-center space-x-2">
                                  <MapPin className={`w-3.5 h-3.5 ${isSelected ? 'text-emerald-600' : 'text-slate-400'}`} />
                                  <span>{loc}</span>
                                </div>
                                {isSelected && <Check className="w-4 h-4 text-emerald-600 stroke-[2.5]" />}
                              </button>
                            );
                          })}

                          {filteredLocalities.length === 0 && localitySearch.trim() && (
                            <button
                              type="button"
                              onClick={() => handleAddNewLocality(localitySearch.trim())}
                              className="w-full p-3 bg-emerald-50/70 hover:bg-emerald-100/80 text-left text-xs font-bold text-[#065f46] flex items-center space-x-2 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" />
                              <span>Add &quot;<strong className="text-slate-900">{localitySearch.trim()}</strong>&quot; area to list</span>
                            </button>
                          )}
                        </div>

                      </div>
                    )}
                  </div>
                  {fieldErrors.area && (
                    <p className="text-[11px] font-bold text-rose-600 mt-1 px-1">{fieldErrors.area}</p>
                  )}
                </div>

                {/* City & State Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div id="field-city">
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      City *
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        clearFieldError('city');
                      }}
                      placeholder="e.g. Surat, Mumbai, Ahmedabad..."
                      className={`w-full rounded-2xl border px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:outline-none transition-all ${
                        fieldErrors.city
                          ? 'border-rose-400 ring-2 ring-rose-500/15 bg-rose-50/30'
                          : 'border-slate-200 bg-slate-50/50 focus:border-emerald-600 focus:bg-white'
                      }`}
                    />
                    {fieldErrors.city && (
                      <p className="text-[11px] font-bold text-rose-600 mt-1 px-1">{fieldErrors.city}</p>
                    )}
                  </div>
                  <div id="field-groundState">
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      State *
                    </label>
                    <input
                      type="text"
                      value={groundState}
                      onChange={(e) => {
                        setGroundState(e.target.value);
                        clearFieldError('groundState');
                      }}
                      placeholder="e.g. Gujarat, Maharashtra..."
                      className={`w-full rounded-2xl border px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:outline-none transition-all ${
                        fieldErrors.groundState
                          ? 'border-rose-400 ring-2 ring-rose-500/15 bg-rose-50/30'
                          : 'border-slate-200 bg-slate-50/50 focus:border-emerald-600 focus:bg-white'
                      }`}
                    />
                    {fieldErrors.groundState && (
                      <p className="text-[11px] font-bold text-rose-600 mt-1 px-1">{fieldErrors.groundState}</p>
                    )}
                  </div>
                </div>

              </div>

            </div>

            {/* Operating Hours */}
            <div id="field-openTime" className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900">
                  Operating Daily Hours <span className="text-[10px] font-normal text-slate-400">સમયગાળો</span>
                </label>
                <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                  {formatOperatingHours(openTime, closeTime)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-500 font-bold block">Opens (શરૂઆત):</span>
                    <span className="text-xs font-black text-emerald-800">{formatTimeWithAMPM(openTime)}</span>
                  </div>
                  <input
                    type="time"
                    value={openTime}
                    onChange={(e) => {
                      const nextOpen = e.target.value;
                      const prevOpen = openTime;
                      setOpenTime(nextOpen);
                      setPitches((prev) =>
                        prev.map((p) =>
                          !p.weekendStartTime || p.weekendStartTime === prevOpen
                            ? { ...p, weekendStartTime: nextOpen }
                            : p
                        )
                      );
                      clearFieldError('openTime');
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-500 font-bold block">Closes (બંધ):</span>
                    <span className="text-xs font-black text-emerald-800">{formatTimeWithAMPM(closeTime)}</span>
                  </div>
                  <input
                    type="time"
                    value={closeTime}
                    onChange={(e) => {
                      const nextClose = e.target.value;
                      const prevClose = closeTime;
                      setCloseTime(nextClose);
                      setPitches((prev) =>
                        prev.map((p) => ({
                          ...p,
                          ...(!p.weekendEndTime || p.weekendEndTime === prevClose ? { weekendEndTime: nextClose } : {}),
                          ...(!p.nightEndTime || p.nightEndTime === prevClose ? { nightEndTime: nextClose } : {}),
                        }))
                      );
                      clearFieldError('openTime');
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {fieldErrors.openTime && (
                <p className="text-[11px] font-bold text-rose-600 px-1">{fieldErrors.openTime}</p>
              )}

              {/* Quick Preset Hours */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] font-semibold text-slate-400">Surat Timings:</span>
                {[
                  { label: '06:00 AM - 02:00 AM', open: '06:00', close: '02:00' },
                  { label: '06:00 AM - 12:00 AM', open: '06:00', close: '00:00' },
                  { label: '24 Hours Open', open: '00:00', close: '23:59' }
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      const prevOpen = openTime;
                      const prevClose = closeTime;
                      setOpenTime(preset.open);
                      setCloseTime(preset.close);
                      setPitches((prev) =>
                        prev.map((p) => ({
                          ...p,
                          ...(!p.weekendStartTime || p.weekendStartTime === prevOpen ? { weekendStartTime: preset.open } : {}),
                          ...(!p.weekendEndTime || p.weekendEndTime === prevClose ? { weekendEndTime: preset.close } : {}),
                          ...(!p.nightEndTime || p.nightEndTime === prevClose ? { nightEndTime: preset.close } : {}),
                        }))
                      );
                      clearFieldError('openTime');
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                      openTime === preset.open && closeTime === preset.close
                        ? 'bg-[#065f46] text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Action Row */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            {existingGround && (
              <button
                type="button"
                onClick={() => {
                  if (hasUnsavedWizardData) {
                    setShowLeaveConfirmModal(true);
                    return;
                  }
                  setViewMode('OVERVIEW');
                }}
                className="py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs text-center flex items-center justify-center hover:bg-slate-50"
              >
                <span>Dashboard</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const errors: Record<string, string> = {};
                if (!groundName.trim()) {
                  errors.groundName = 'Please enter your Ground / Arena Name.';
                }
                if (groundPhone.length !== 10) {
                  errors.groundPhone = 'Please enter a valid 10-digit mobile number.';
                }
                if (!mapUrl.trim() || !/^https?:\/\/.+/i.test(mapUrl.trim())) {
                  errors.mapUrl = 'Please paste a valid Google Maps Location Link (starting with https://).';
                }
                if (!addressLine.trim()) {
                  errors.addressLine = 'Please enter your Street Address & Landmark.';
                }
                if (!area || !area.trim()) {
                  errors.area = 'Please select or add your Area / Locality.';
                }
                if (!city.trim()) {
                  errors.city = 'Please enter your City.';
                }
                if (!groundState.trim()) {
                  errors.groundState = 'Please enter your State.';
                }
                if (openTime === closeTime) {
                  errors.openTime = 'Opening and closing times cannot be identical.';
                }

                if (Object.keys(errors).length > 0) {
                  setFieldErrors(errors);
                  const firstKey = Object.keys(errors)[0];
                  document.getElementById(`field-${firstKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  return;
                }

                setFieldErrors({});
                setMaxUnlockedStep((prev) => Math.max(prev, 2));
                setCurrentStep(2);
              }}
              className={`${existingGround ? 'col-span-2' : 'col-span-3'} py-3.5 stitch-btn-orange text-xs flex items-center justify-center space-x-2 cursor-pointer shadow-md font-bold`}
            >
              <span>Save & Next: Pitches</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 2: BOX & PITCH SETUP + PRICING (MATCHES USER SCREENSHOT EXACTLY) */}
      {/* =================================================================== */}
      {currentStep === 2 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          {/* Multiple Pitch Selector Control Bar */}
          <div className="p-3.5 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
            {/* Header: Title + Count + Pinned Always-Visible Add Box Button */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#065f46] flex items-center justify-center text-sm font-bold shadow-xs">
                  🏏
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-xs font-black text-slate-900 tracking-tight">Configured Boxes</h3>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {pitches.length} {pitches.length === 1 ? 'Box' : 'Boxes'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400">દરેક બોક્સ સિલેક્ટ કરી સેટિંગ્સ બદલો</p>
                </div>
              </div>

              {/* Pinned Add Box Button (Never gets hidden) */}
              <button
                type="button"
                onClick={handleAddNewPitch}
                className="px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 active:scale-95 text-[#ff6813] border border-orange-200 text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer flex-shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Box</span>
              </button>
            </div>

            {/* Scrollable Tabs Row with Left & Right Arrow Buttons */}
            <div className="relative flex items-center">
              {/* Left Arrow Button */}
              {canScrollLeft && (
                <button
                  type="button"
                  onClick={() => scrollTabs('left')}
                  className="absolute left-0 z-10 w-7 h-7 rounded-full bg-white/95 shadow-md border border-slate-200 text-slate-700 hover:text-emerald-800 hover:bg-white flex items-center justify-center transition-all cursor-pointer -ml-1.5"
                  aria-label="Previous Box"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}

              {/* Tabs Scroll Area */}
              <div
                ref={tabsContainerRef}
                onWheel={(e) => {
                  if (e.deltaY !== 0 && tabsContainerRef.current) {
                    tabsContainerRef.current.scrollBy({ left: e.deltaY, behavior: 'smooth' });
                  }
                }}
                className="flex items-center space-x-2 overflow-x-auto py-1 px-1 scroll-smooth w-full scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {pitches.map((p, idx) => {
                  const isActive = activePitchIndex === idx;
                  return (
                    <div
                      key={p.id || idx}
                      data-tab-index={idx}
                      className={`flex items-center rounded-2xl border transition-all flex-shrink-0 ${
                        isActive
                          ? 'bg-[#065f46] text-white border-emerald-700 shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActivePitchIndex(idx)}
                        className="pl-3 pr-2 py-2 text-xs font-bold flex items-center space-x-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-emerald-300 animate-pulse' : 'bg-slate-300'}`} />
                        <span>Pitch #{idx + 1}: {p.name.split(' (')[0] || p.name}</span>
                      </button>
                      {pitches.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemovePitch(idx);
                          }}
                          title={`Delete Pitch #${idx + 1}`}
                          className={`pr-2.5 pl-1 py-2 text-xs font-bold transition-colors cursor-pointer ${
                            isActive
                              ? 'text-emerald-200 hover:text-white'
                              : 'text-slate-400 hover:text-rose-600'
                          }`}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}

              </div>

              {/* Right Arrow Button */}
              {canScrollRight && (
                <button
                  type="button"
                  onClick={() => scrollTabs('right')}
                  className="absolute right-0 z-10 w-7 h-7 rounded-full bg-white/95 shadow-md border border-slate-200 text-slate-700 hover:text-emerald-800 hover:bg-white flex items-center justify-center transition-all cursor-pointer -mr-1.5"
                  aria-label="Next Box"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Unified Pitch Configuration Card (Specifications + Pricing & Duration) */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-5">
            
            {/* Card Master Header: Pitch Title, Prev/Next Switcher, & Single Delete Button */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-[#065f46] flex items-center justify-center text-sm font-bold shadow-xs">
                  🏏
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-sm font-black text-slate-900 tracking-tight">
                      {activePitch.name || `Pitch #${activePitchIndex + 1}`}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                      Box {activePitchIndex + 1} of {pitches.length}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400">બોક્સ સાઇઝ, ફોર્મેટ અને રેટિંગ વિગતો</p>
                </div>
              </div>

              {/* Quick Prev / Next Navigator & Single Delete Button */}
              <div className="flex items-center space-x-2">
                {pitches.length > 1 && (
                  <div className="flex items-center bg-slate-100 rounded-xl p-0.5 border border-slate-200">
                    <button
                      type="button"
                      disabled={activePitchIndex === 0}
                      onClick={() => setActivePitchIndex((prev) => Math.max(0, prev - 1))}
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-600 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Previous Box"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-1.5 text-[10px] font-black text-slate-700 whitespace-nowrap">
                      {activePitchIndex + 1}/{pitches.length}
                    </span>
                    <button
                      type="button"
                      disabled={activePitchIndex === pitches.length - 1}
                      onClick={() => setActivePitchIndex((prev) => Math.min(pitches.length - 1, prev + 1))}
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-600 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Next Box"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {pitches.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemovePitch(activePitchIndex)}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                    title={`Delete Pitch #${activePitchIndex + 1}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Box</span>
                  </button>
                )}
              </div>
            </div>

            {/* SECTION 1: Box & Pitch Specifications */}
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <div className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                  ⚙️
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    1. Pitch Specifications
                  </h4>
                  <p className="text-[10px] text-slate-400">પીચ પ્રકાર અને ક્ષમતા (Court Specs)</p>
                </div>
              </div>

              {/* Box Name */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-900">Box / Pitch Name *</label>
                  <span className="text-[10px] text-slate-400">બોક્સનું નામ</span>
                </div>
                <div className="flex items-center rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 focus-within:border-emerald-600 focus-within:bg-white transition-all">
                  <input
                    type="text"
                    value={activePitch.name}
                    onChange={(e) => updateActivePitch({ name: e.target.value })}
                    placeholder="e.g. Box A (Main Floodlight Pitch)"
                    className="w-full bg-transparent text-xs font-bold text-slate-900 focus:outline-none"
                  />
                  <Check className="w-4 h-4 text-emerald-600 ml-2" />
                </div>
              </div>

              {/* Pitch Enclosure Type */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-900">Pitch Enclosure Type</label>
                  <span className="text-[10px] text-slate-400">પીચ કવરેજ</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'THREE_SIXTY', title: '360° Netting', sub: 'Closed Box' },
                    { id: 'OPEN', title: 'Open Turf', sub: 'ખુલ્લા ટર્ફ' },
                    { id: 'CLOSED', title: 'Covered Roof', sub: 'શેડ વાળું' },
                  ].map((t) => {
                    const isSelected = activePitch.type === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => updateActivePitch({ type: t.id as TurfType })}
                        className={`p-2.5 rounded-2xl border text-center transition-all ${
                          isSelected
                            ? 'bg-[#065f46] text-white border-[#065f46] shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">{t.title}</div>
                        <div className={`text-[9px] mt-0.5 ${isSelected ? 'text-emerald-200' : 'text-slate-400'}`}>
                          {t.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dimensions */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-900">Dimensions (In Feet)</label>
                  <span className="text-[10px] text-slate-400">માપ (ફૂટ માં)</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-slate-400 font-medium">Width (પહોળાઈ)</div>
                      <input
                        type="number"
                        value={activePitch.widthFt}
                        onChange={(e) => updateActivePitch({ widthFt: e.target.value })}
                        className="bg-transparent text-sm font-black text-slate-900 w-16 focus:outline-none"
                      />
                    </div>
                    <span className="text-xs font-bold text-slate-400">ft</span>
                  </div>

                  <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-slate-400 font-medium">Length (લંબાઈ)</div>
                      <input
                        type="number"
                        value={activePitch.lengthFt}
                        onChange={(e) => updateActivePitch({ lengthFt: e.target.value })}
                        className="bg-transparent text-sm font-black text-slate-900 w-16 focus:outline-none"
                      />
                    </div>
                    <span className="text-xs font-bold text-slate-400">ft</span>
                  </div>
                </div>
              </div>

              {/* Ideal Squad Format */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-900">Ideal Squad Format</label>
                  <span className="text-[10px] text-slate-400">ખેલાડી ક્ષમતા</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: '6v6', title: '6 vs 6', sub: '(12 Players)' },
                    { id: '7v7', title: '7 vs 7', sub: '(14 Recommended)' },
                    { id: '8v8', title: '8 vs 8', sub: '(16 Players)' },
                  ].map((f) => {
                    const isSelected = activePitch.squadFormat === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateActivePitch({ squadFormat: f.id as any })}
                        className={`p-2.5 rounded-2xl border text-center transition-all ${
                          isSelected
                            ? 'bg-[#065f46] text-white border-[#065f46] shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">{f.title}</div>
                        <div className={`text-[9px] mt-0.5 ${isSelected ? 'text-emerald-200' : 'text-slate-400'}`}>
                          {f.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Subtle Divider between Section 1 and Section 2 */}
            <div className="border-t border-slate-200/80 pt-1" />

            {/* SECTION 2: Hourly Pricing & Duration */}
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <div className="w-6 h-6 rounded-lg bg-orange-50 text-orange-700 flex items-center justify-center text-xs font-bold">
                  ₹
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    2. Hourly Pricing & Slot Duration
                  </h4>
                  <p className="text-[10px] text-slate-400">દર કલાકનો ભાવ અને સમયગાળો</p>
                </div>
              </div>

              {/* Daytime Rate */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-start space-x-2.5 min-w-0">
                  <Sun className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">Daytime Rate</div>
                    <div className="flex items-center flex-wrap gap-1 mt-1">
                      <input
                        type="time"
                        value={activePitch.dayStartTime || '06:00'}
                        onChange={(e) => updateActivePitch({ dayStartTime: e.target.value })}
                        className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700 focus:outline-none focus:border-emerald-500"
                      />
                      <span className="text-[10px] text-slate-400">to</span>
                      <input
                        type="time"
                        value={activePitch.dayEndTime || '18:00'}
                        onChange={(e) => updateActivePitch({ dayEndTime: e.target.value })}
                        className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-1 flex-shrink-0">
                  <span className="text-sm font-black text-slate-900">₹</span>
                  <input
                    type="number"
                    value={activePitch.dayRate}
                    onChange={(e) => updateActivePitch({ dayRate: e.target.value })}
                    className="w-16 p-1 rounded-lg bg-white border border-slate-200 text-sm font-black text-slate-900 text-center focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-400">/hr</span>
                </div>
              </div>

              {/* Night Rate (Highlighted with Orange Accent) */}
              <div className="p-3 rounded-2xl bg-orange-50/70 border border-orange-200 flex items-center justify-between gap-2 relative overflow-hidden">
                <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#ff6813]" />
                <div className="flex items-start space-x-2.5 min-w-0 pl-1">
                  <Zap className="w-4 h-4 text-[#ff6813] mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className="text-xs font-bold text-slate-900">Night Rate</span>
                      <span className="px-1.5 py-0.2 rounded bg-orange-200 text-orange-900 text-[9px] font-bold">
                        રાત્રિ / ફ્લડલાઇટ
                      </span>
                    </div>
                    <div className="flex items-center flex-wrap gap-1 mt-1">
                      <input
                        type="time"
                        value={activePitch.nightStartTime || '18:00'}
                        onChange={(e) => updateActivePitch({ nightStartTime: e.target.value })}
                        className="px-1.5 py-0.5 rounded-md bg-white border border-orange-200 text-[10px] font-bold text-slate-700 focus:outline-none focus:border-[#ff6813]"
                      />
                      <span className="text-[10px] text-slate-500">to</span>
                      <input
                        type="time"
                        value={activePitch.nightEndTime || closeTime || '02:00'}
                        onChange={(e) => updateActivePitch({ nightEndTime: e.target.value })}
                        className="px-1.5 py-0.5 rounded-md bg-white border border-orange-200 text-[10px] font-bold text-slate-700 focus:outline-none focus:border-[#ff6813]"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-1 flex-shrink-0">
                  <span className="text-sm font-black text-[#ff6813]">₹</span>
                  <input
                    type="number"
                    value={activePitch.primeRate}
                    onChange={(e) => updateActivePitch({ primeRate: e.target.value })}
                    className="w-16 p-1 rounded-lg bg-white border border-orange-300 text-sm font-black text-[#ff6813] text-center focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-400">/hr</span>
                </div>
              </div>

              {/* Weekend Rate */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-start space-x-2.5 min-w-0">
                  <Calendar className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className="text-xs font-bold text-slate-900">Weekend Rate</span>
                      <span className="text-[10px] text-slate-400">(Sat & Sun)</span>
                    </div>
                    <div className="flex items-center flex-wrap gap-1 mt-1">
                      <input
                        type="time"
                        value={activePitch.weekendStartTime || openTime || '06:00'}
                        onChange={(e) => updateActivePitch({ weekendStartTime: e.target.value })}
                        className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700 focus:outline-none focus:border-blue-500"
                      />
                      <span className="text-[10px] text-slate-400">to</span>
                      <input
                        type="time"
                        value={activePitch.weekendEndTime || closeTime || '02:00'}
                        onChange={(e) => updateActivePitch({ weekendEndTime: e.target.value })}
                        className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-1 flex-shrink-0">
                  <span className="text-sm font-black text-slate-900">₹</span>
                  <input
                    type="number"
                    value={activePitch.weekendRate}
                    onChange={(e) => updateActivePitch({ weekendRate: e.target.value })}
                    className="w-16 p-1 rounded-lg bg-white border border-slate-200 text-sm font-black text-slate-900 text-center focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-400">/hr</span>
                </div>
              </div>

              {/* Hourly Slots Note */}
              <p className="text-[10px] text-slate-500">
                💡 Slots are shown in 1-hour (60-minute) intervals. Players can select consecutive slots as needed.
              </p>

            </div>

          </div>

          {/* Surat Onboarding Support Banner */}
          <div className="p-4 rounded-3xl bg-blue-50/80 border border-blue-100 shadow-sm space-y-3">
            <div className="flex items-start space-x-3">
              <div className="w-9 h-9 rounded-2xl bg-[#ff6813] text-white flex items-center justify-center text-sm flex-shrink-0">
                🏟️
              </div>
              <div>
                <h4 className="text-xs font-black text-slate-900">
                  સુરત ઓનબોર્ડિંગ સહાયતા (Need Help?)
                </h4>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Call our Surat ground team or WhatsApp <strong className="text-slate-900">+91 98250 12345</strong>. We visit your ground in Mota Varachha, Adajan, or Vesu for <strong className="text-emerald-800">free HD photography & slot setup!</strong>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <a
                href="tel:+919825012345"
                className="py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center space-x-1.5 shadow-sm"
              >
                <Phone className="w-3.5 h-3.5 text-slate-600" />
                <span>Call Team</span>
              </a>

              <a
                href="https://wa.me/919825012345"
                target="_blank"
                rel="noreferrer"
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center space-x-1.5 shadow-sm"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>

          {/* Bottom Action Navigation */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs text-center flex items-center justify-center space-x-1 hover:bg-slate-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back: Info</span>
            </button>

            {step2Error && (
              <div className="col-span-3 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                <span>{step2Error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const invalidIdx = pitches.findIndex(
                  (p) =>
                    !p.name.trim() ||
                    !(Number(p.widthFt) > 0) ||
                    !(Number(p.lengthFt) > 0) ||
                    !(Number(p.dayRate) > 0) ||
                    !(Number(p.primeRate) > 0) ||
                    !(Number(p.weekendRate) > 0)
                );
                if (invalidIdx !== -1) {
                  setActivePitchIndex(invalidIdx);
                  setStep2Error(`Please fill valid dimensions and rates (> 0) for ${pitches[invalidIdx].name || `Box ${invalidIdx + 1}`}.`);
                  return;
                }
                const invalidTimeIdx = pitches.findIndex((p) => {
                  const dStart = p.dayStartTime || '06:00';
                  const dEnd = p.dayEndTime || '18:00';
                  const nStart = p.nightStartTime || '18:00';
                  const nEnd = p.nightEndTime || closeTime || '02:00';
                  const wStart = p.weekendStartTime || openTime || '06:00';
                  const wEnd = p.weekendEndTime || closeTime || '02:00';
                  return dStart === dEnd || nStart === nEnd || wStart === wEnd;
                });
                if (invalidTimeIdx !== -1) {
                  setActivePitchIndex(invalidTimeIdx);
                  setStep2Error(`Start and end times cannot be identical for ${pitches[invalidTimeIdx].name || `Box ${invalidTimeIdx + 1}`}.`);
                  return;
                }
                setStep2Error(null);
                setMaxUnlockedStep((prev) => Math.max(prev, 3));
                setCurrentStep(3);
              }}
              className="col-span-2 py-3.5 stitch-btn-orange text-xs flex items-center justify-center space-x-2 cursor-pointer shadow-md font-bold"
            >
              <span>Save & Next: Facility</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 3: FACILITY & AMENITIES (Only fields for Step 3) */}
      {/* =================================================================== */}
      {currentStep === 3 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-4">
            
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center text-sm">
                ⚡
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">Facilities & Turf Amenities</h3>
                <p className="text-[10px] text-slate-400">ખેલાડીઓ માટે ઉપલબ્ધ સુવિધાઓ</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Select all amenities available at your turf. Players in Surat filter box cricket venues by amenities like Floodlights, Parking, and Chilled Water.
            </p>

            {/* Amenities Grid */}
            <div className="grid grid-cols-1 gap-2">
              {AMENITY_OPTIONS.map((am) => {
                const isSelected = selectedAmenities.map(normalizeAmenity).includes(normalizeAmenity(am.name));
                return (
                  <button
                    key={am.id}
                    type="button"
                    onClick={() => toggleAmenity(am.name)}
                    className={`p-3 rounded-2xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/80 border-emerald-500 shadow-sm'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <span className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-base">
                        {am.icon}
                      </span>
                      <div>
                        <div className={`text-xs font-bold ${isSelected ? 'text-emerald-950 font-black' : 'text-slate-800'}`}>
                          {am.name}
                        </div>
                        <div className="text-[10px] text-slate-400">{am.guj}</div>
                      </div>
                    </div>

                    <div className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors ${
                      isSelected ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                    }`}>
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Row */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs text-center flex items-center justify-center space-x-1 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back: Pitches</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMaxUnlockedStep((prev) => Math.max(prev, 4));
                setCurrentStep(4);
              }}
              className="col-span-2 py-3.5 stitch-btn-orange text-xs flex items-center justify-center space-x-2 cursor-pointer shadow-md font-bold"
            >
              <span>Save & Next: Photos & Policy</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {currentStep === 4 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-4">
            
            {/* Header: Title + Photo Counter */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#065f46] flex items-center justify-center text-sm font-bold shadow-xs">
                  📷
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Photos & Refund Policy</h3>
                  <p className="text-[10px] text-slate-400">ટર્ફના ફોટા અપલોડ કરો અને રદ કરવાની નીતિ સેટ કરો</p>
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                galleryImages.length >= 12
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}>
                {galleryImages.length}/12 Photos
              </span>
            </div>

            {/* Empty State when no photos exist */}
            {galleryImages.length === 0 && (
              <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-1">
                <p className="text-xs font-bold text-slate-700">No photos uploaded yet</p>
                <p className="text-[10px] text-slate-400">Upload photos for your ground showcase (optional — you can add them later)</p>
              </div>
            )}

            {/* 1. Primary Cover Photo Hero View (Click to Preview) */}
            {galleryImages.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 px-0.5">
                  <span className="flex items-center space-x-1">
                    <span>⭐ Primary Cover Photo</span>
                    <span className="text-[10px] text-slate-400 font-normal">(મેઇન લિસ્ટિંગ ફોટો)</span>
                  </span>
                  <span className="text-[10px] text-emerald-700 font-medium">Visible first to players</span>
                </div>

                <div 
                  onClick={() => setPreviewPhotoIndex(0)}
                  className="relative h-44 rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 group shadow-sm cursor-pointer hover:border-emerald-500 transition-all"
                  title="Click to preview full size photo"
                >
                  <img
                    src={galleryImages[0]}
                    alt="Ground cover photo"
                    className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                  
                  <span className="absolute top-2 left-2 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider shadow-sm flex items-center space-x-1">
                    <span>✓ Main Cover</span>
                  </span>

                  <div className="absolute top-2 right-2 flex items-center space-x-1.5 z-10">
                    <span className="px-2 py-0.5 rounded-lg bg-black/60 text-white text-[10px] font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                      🔍 Preview
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemovePhoto(0);
                      }}
                      className="w-7 h-7 rounded-full bg-black/60 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer shadow-sm"
                      title="Remove Cover Photo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="absolute bottom-2.5 left-3 text-white text-xs font-bold drop-shadow-sm flex items-center space-x-1.5">
                    <span>Photo #1 • Main Ground Cover</span>
                  </div>
                </div>
              </div>
            )}

            {/* 2. Additional Photos Grid (Click to Preview) */}
            {galleryImages.length > 1 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 px-0.5">
                  <span>Additional Showcase Photos ({galleryImages.length - 1})</span>
                  <span className="text-[10px] text-slate-400">Click to preview • Tap ★ to set cover</span>
                </div>

                <div className="max-h-52 overflow-y-auto pr-1 rounded-2xl">
                  <div className="grid grid-cols-3 gap-2">
                    {galleryImages.slice(1).map((img, idx) => {
                      const actualIndex = idx + 1;
                      return (
                        <div
                          key={actualIndex}
                          onClick={() => setPreviewPhotoIndex(actualIndex)}
                          className="relative aspect-square rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 group shadow-xs cursor-pointer hover:border-emerald-500 transition-all"
                          title="Click to preview full size photo"
                        >
                          <img
                            src={img}
                            alt={`Ground photo ${actualIndex + 1}`}
                            className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-200"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <span className="text-white text-xs font-bold drop-shadow-md">🔍 Preview</span>
                          </div>
                          
                          {/* Quick Action Buttons */}
                          <div className="absolute top-1 right-1 flex items-center space-x-1 z-10">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSetCoverPhoto(actualIndex);
                              }}
                              className="w-6 h-6 rounded-lg bg-black/70 hover:bg-amber-500 text-amber-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer text-[10px]"
                              title="Set as Main Cover Photo"
                            >
                              ★
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemovePhoto(actualIndex);
                              }}
                              className="w-6 h-6 rounded-lg bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                              title="Remove photo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <span className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-bold">
                            #{actualIndex + 1}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Hidden File Input for Device Upload */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept="image/*"
              multiple
              className="hidden"
            />

            {/* Direct Device File Upload Box with Drag & Drop */}
            {galleryImages.length < MAX_PHOTOS ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingPhoto(true);
                }}
                onDragLeave={() => setIsDraggingPhoto(false)}
                onDrop={handleDropFiles}
                className={`p-4 rounded-3xl border-2 border-dashed transition-all text-center cursor-pointer group flex flex-col items-center justify-center space-y-2 active:scale-[0.99] ${
                  isDraggingPhoto
                    ? 'border-emerald-600 bg-emerald-100/60 scale-[1.01]'
                    : 'border-emerald-300 hover:border-emerald-600 bg-emerald-50/40 hover:bg-emerald-50/70'
                }`}
              >
                <div className="w-10 h-10 rounded-2xl bg-white border border-emerald-100 text-[#065f46] shadow-sm flex items-center justify-center group-hover:scale-110 transition-transform">
                  {isUploadingPhotos ? (
                    <Loader2 className="w-5 h-5 text-[#065f46] animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5 text-[#065f46]" />
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="text-xs font-black text-slate-900 group-hover:text-emerald-950">
                    {isUploadingPhotos
                      ? 'Uploading photos to cloud...'
                      : galleryImages.length === 0
                      ? 'Upload Turf Photos'
                      : '+ Add More Photos'}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Select from gallery or drag & drop ({MAX_PHOTOS - galleryImages.length} slots left)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isUploadingPhotos}
                  onClick={(e) => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-[#065f46] hover:bg-[#044e3a] disabled:opacity-60 text-white text-xs font-bold shadow-md shadow-emerald-900/15 flex items-center space-x-1.5 transition-all cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Choose Photos</span>
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-center text-xs font-bold text-emerald-800">
                ✅ Maximum limit of 12 photos reached.
              </div>
            )}

            {photoUploadError && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                <span>{photoUploadError}</span>
              </div>
            )}

          </div>

          {/* Cancellation & Refund Policy Toggle + Presets */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3.5">
            {(ownerGrounds.length > 1 || (ownerGrounds.length >= 1 && !isEditingExisting)) && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-900 text-[11px] flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Shared Account Setting:</span> Your cancellation &amp; refund policy applies across all {ownerGrounds.length} of your registered grounds. Any change here will update your other grounds too.
                </div>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#065f46] flex items-center justify-center text-sm">
                  🛡️
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">Cancellation & Refund Policy</h3>
                  <p className="text-[10px] text-slate-500">
                    {isRefundPolicyEnabled
                      ? 'Players receive a partial refund based on cancellation time.'
                      : 'No refund policy enabled (bookings are non-refundable).'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !isRefundPolicyEnabled;
                  setIsRefundPolicyEnabled(next);
                  if (next) {
                    if (!refundTiers.some((t) => t.refundPercent > 0)) {
                      setRefundTiers(REFUND_PRESETS[0].tiers);
                    }
                  } else {
                    setRefundTiers([{ hoursBefore: 0, refundPercent: 0 }]);
                  }
                }}
                className={`w-12 h-6 rounded-full transition-colors relative flex items-center p-0.5 flex-shrink-0 cursor-pointer ${
                  isRefundPolicyEnabled ? 'bg-[#065f46]' : 'bg-slate-300'
                }`}
                aria-label="Toggle Cancellation & Refund Policy"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                    isRefundPolicyEnabled ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {isRefundPolicyEnabled && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {REFUND_PRESETS.map((preset) => {
                    const isSelected = !showCustomRefundEditor && activeRefundPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setShowCustomRefundEditor(false);
                          handleApplyRefundPreset(preset.tiers);
                        }}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#065f46] bg-emerald-50/70 ring-1 ring-emerald-500 shadow-xs'
                            : 'border-slate-200 bg-slate-50/60 hover:bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="text-xs font-black text-slate-900">{preset.name}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-emerald-700 stroke-[3] flex-shrink-0" />}
                        </div>
                        <p className="text-[10px] text-slate-500 leading-snug">{preset.description}</p>
                      </button>
                    );
                  })}

                  {/* 4th Option: Custom Policy Card */}
                  <button
                    type="button"
                    onClick={() => setShowCustomRefundEditor(true)}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      showCustomRefundEditor || activeRefundPreset === 'custom'
                        ? 'border-[#ff6813] bg-orange-50/70 ring-1 ring-[#ff6813] shadow-xs'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-xs font-black text-slate-900 flex items-center gap-1">
                        <Sliders className="w-3.5 h-3.5 text-[#ff6813]" />
                        <span>Custom Policy</span>
                      </span>
                      {(showCustomRefundEditor || activeRefundPreset === 'custom') && (
                        <Check className="w-3.5 h-3.5 text-[#ff6813] stroke-[3] flex-shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 leading-snug">
                      Set your own cancellation hours & refund percentage
                    </p>
                  </button>
                </div>

                {/* Custom Tier Editor (Only shown when Custom Policy is selected) */}
                {(showCustomRefundEditor || activeRefundPreset === 'custom') && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-800">Your Custom Refund Rules</span>
                      <button
                        type="button"
                        onClick={handleAddRefundTier}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Rule</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {refundTiers.map((tier, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-slate-200">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 font-medium">
                            <span>If cancelled</span>
                            <input
                              type="number"
                              min={0}
                              max={72}
                              value={tier.hoursBefore}
                              onChange={(e) => handleUpdateTierHours(idx, Math.max(0, Number(e.target.value)))}
                              className="w-12 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-1 text-center focus:outline-none focus:border-emerald-600"
                            />
                            <span>+ hrs before → Refund</span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={tier.refundPercent}
                              onChange={(e) => handleUpdateTierPercent(idx, Math.min(100, Math.max(0, Number(e.target.value))))}
                              className="w-12 text-xs font-bold text-emerald-800 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-1 text-center focus:outline-none focus:border-emerald-600"
                            />
                            <span>%</span>
                          </div>
                          {refundTiers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRefundTier(idx)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer flex-shrink-0"
                              title="Remove rule"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action Row */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCurrentStep(3)}
              className="py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs text-center flex items-center justify-center space-x-1 hover:bg-slate-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back: Facility</span>
            </button>

            <button
              type="button"
              disabled={isUploadingPhotos}
              onClick={() => {
                if (isUploadingPhotos) return;
                setMaxUnlockedStep((prev) => Math.max(prev, 5));
                setCurrentStep(5);
              }}
              className="col-span-2 py-3.5 stitch-btn-orange text-xs flex items-center justify-center space-x-2 cursor-pointer shadow-md font-bold disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isUploadingPhotos ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading Photos...</span>
                </>
              ) : (
                <>
                  <span>Save & Next: Review</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 5: FINAL REVIEW & ONBOARDING (FULL DATA VERIFICATION & SAVE)   */}
      {/* =================================================================== */}
      {currentStep === 5 && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          {/* Welcome / Verification Header */}
          <div className="p-4 rounded-3xl bg-gradient-to-r from-emerald-800 to-[#065f46] text-white shadow-md space-y-1.5">
            <div className="flex items-center space-x-2 text-xs font-bold text-emerald-200">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>Step 5: Final Review & Onboarding</span>
            </div>
            <h2 className="text-sm font-black">
              તમારી ગ્રાઉન્ડ વિગતો ચકાસો અને ઓનબોર્ડિંગ પૂર્ણ કરો
            </h2>
            <p className="text-[11px] text-emerald-100/90 leading-relaxed">
              Verify all ground information below. If you want to make changes, tap "Edit" on any section. Once confirmed, your turf will be live for players to book!
            </p>
          </div>

          {/* Section 1 Review: Basic Ground Info */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <span className="text-base">📝</span>
                <div>
                  <h3 className="text-xs font-black text-slate-900">1. Basic Ground Info</h3>
                  <p className="text-[10px] text-slate-400">નામ, સંપર્ક અને સરનામું</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="px-2.5 py-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#065f46] font-bold text-xs flex items-center space-x-1 border border-slate-200 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                <span>Edit</span>
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 text-[11px]">Ground Name:</span>
                <span className="font-bold text-slate-900 text-right">{groundName || 'Not Set'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 text-[11px]">Contact Phone:</span>
                <span className="font-bold text-slate-900 font-mono">+91 {extract10Digits(groundPhone)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 text-[11px]">Area / Locality:</span>
                <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                  📍 {area}{city ? `, ${city}` : ''}{groundState ? `, ${groundState}` : ''}
                </span>
              </div>
              <div className="flex justify-between items-start">
                <span className="text-slate-500 text-[11px] flex-shrink-0 mr-2">Address:</span>
                <span className="font-medium text-slate-700 text-right text-[11px]">
                  {addressLine}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 text-[11px]">Daily Hours:</span>
                <span className="font-bold text-slate-900 font-mono text-xs">
                  {formatOperatingHours(openTime, closeTime)}
                </span>
              </div>
            </div>
          </div>

          {/* Section 2 Review: Pitches & Rates */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <span className="text-base">🏏</span>
                <div>
                  <h3 className="text-xs font-black text-slate-900">2. Pitches & Pricing</h3>
                  <p className="text-[10px] text-slate-400">{pitches.length} Pitches Configured</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="px-2.5 py-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#065f46] font-bold text-xs flex items-center space-x-1 border border-slate-200 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                <span>Edit</span>
              </button>
            </div>

            <div className="space-y-3">
              {(() => {
                const groups: Record<string, { type: TurfType; title: string; icon: string; pitches: PitchFormState[] }> = {};
                pitches.forEach((p) => {
                  const key = p.type || 'THREE_SIXTY';
                  if (!groups[key]) {
                    let title = '360° Turf Arena';
                    let icon = '🕸️';
                    if (key === 'OPEN') {
                      title = 'Open Sky Box';
                      icon = '🌤️';
                    } else if (key === 'CLOSED') {
                      title = 'Covered Roof Turf';
                      icon = '🏠';
                    }
                    groups[key] = { type: key, title, icon, pitches: [] };
                  }
                  groups[key].pitches.push(p);
                });

                return Object.values(groups).map((grp) => (
                  <div key={grp.type} className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/60">
                      <div className="flex items-center space-x-1.5 text-xs font-black text-slate-900">
                        <span>{grp.icon}</span>
                        <span>Tag ({grp.title})</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {grp.pitches.length} {grp.pitches.length === 1 ? 'Pitch' : 'Pitches'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {grp.pitches.map((p, idx) => (
                        <div key={p.id || idx} className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-slate-900">{p.name}</span>
                            <span className="text-[10px] font-mono text-slate-500 font-bold">
                              {p.widthFt} × {p.lengthFt} ft
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5 gap-2">
                            <span>👥 {p.squadFormat} Format</span>
                            <span className="font-bold text-emerald-800 text-right">
                              Day ₹{p.dayRate} • Night ₹{p.primeRate} • Wknd ₹{p.weekendRate}/hr
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>

          {/* Section 3 Review: Amenities & Facilities */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <span className="text-base">⚡</span>
                <div>
                  <h3 className="text-xs font-black text-slate-900">3. Amenities & Facilities</h3>
                  <p className="text-[10px] text-slate-400">{selectedAmenities.length} Features Selected</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentStep(3)}
                className="px-2.5 py-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#065f46] font-bold text-xs flex items-center space-x-1 border border-slate-200 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                <span>Edit</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {selectedAmenities.map((am) => (
                <span key={am} className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-800 text-[11px] font-bold flex items-center space-x-1">
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span>{am}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Section 4 Review: Photos */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <span className="text-base">📷</span>
                <div>
                  <h3 className="text-xs font-black text-slate-900">4. Photos & Policy</h3>
                  <p className="text-[10px] text-slate-400">{galleryImages.length} Photos Uploaded</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentStep(4)}
                className="px-2.5 py-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#065f46] font-bold text-xs flex items-center space-x-1 border border-slate-200 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                <span>Edit</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {galleryImages.slice(0, 3).map((img, idx) => (
                <div key={idx} className="relative aspect-video rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                  <img src={img} alt={`Ground preview ${idx}`} className="w-full h-full object-cover" />
                </div>
              ))}
            </div>
            {galleryImages.length > 3 && (
              <p className="text-[10px] text-slate-400 text-center">+{galleryImages.length - 3} more photos</p>
            )}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500 text-[11px]">Refund Policy:</span>
              <span className="font-bold text-slate-800 text-[11px] text-right">
                {!isRefundPolicyEnabled || (refundTiers.length === 1 && refundTiers[0].refundPercent === 0)
                  ? 'Disabled (Non-Refundable)'
                  : refundTiers.map((t) => `${t.hoursBefore > 0 ? `${t.hoursBefore}h+` : '<1h'}: ${t.refundPercent}%`).join(' • ')}
              </span>
            </div>
          </div>

          {/* Section 5 Review: UPI Settlement & Payout (Required before Going Live) */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
            {(ownerGrounds.length > 1 || (ownerGrounds.length >= 1 && !isEditingExisting)) && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-900 text-[11px] flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Shared Account Setting:</span> Your UPI ID, payee name, and booking advance % are shared across all your registered grounds. Updating them here will also apply to your other grounds.
                </div>
              </div>
            )}
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <span className="text-base">💳</span>
                <div>
                  <h3 className="text-xs font-black text-slate-900">UPI Settlement &amp; Payout *</h3>
                  <p className="text-[10px] text-slate-400">Required before publishing your ground live</p>
                </div>
              </div>
              {upiId && /^[\w.\-_]{2,256}@[a-zA-Z0-9]{2,64}$/.test(upiId.trim()) && (
                <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  ✓ Ready
                </span>
              )}
            </div>

            <div className="space-y-3">
              <div id="field-upiId">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Owner UPI ID *
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => {
                    setUpiId(e.target.value);
                    clearFieldError('upiId');
                    if (step5Error) setStep5Error(null);
                  }}
                  placeholder="e.g. yourname@okicici or 9876543210@ybl"
                  className={`w-full rounded-2xl border px-3.5 py-2.5 text-xs font-bold text-slate-900 font-mono focus:outline-none transition-all ${
                    fieldErrors.upiId
                      ? 'border-rose-400 ring-2 ring-rose-500/15 bg-rose-50/30'
                      : 'border-slate-200 bg-slate-50/50 focus:border-emerald-600 focus:bg-white'
                  }`}
                />
                {fieldErrors.upiId && (
                  <p className="text-[11px] font-bold text-rose-600 mt-1 px-1">{fieldErrors.upiId}</p>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Payee / Business Name
                  </label>
                  <input
                    type="text"
                    value={upiName}
                    onChange={(e) => setUpiName(e.target.value)}
                    placeholder={groundName || 'Turf Business Name'}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
                  />
                </div>

                {/* Advance Type & Value */}
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-700">
                      Booking Advance Policy
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !requireAdvance;
                        setRequireAdvance(next);
                        if (next && (!advancePercent || Number(advancePercent) <= 0)) {
                          setAdvancePercent(advanceType === 'FIXED' ? '200' : '30');
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                        requireAdvance
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-200 text-slate-700 border-slate-300'
                      }`}
                    >
                      {requireAdvance ? 'Advance Enabled ✓' : '0% (Pay at Turf)'}
                    </button>
                  </div>

                  {requireAdvance && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAdvanceType('PERCENT');
                            if (!advancePercent || Number(advancePercent) > 100 || Number(advancePercent) <= 0) {
                              setAdvancePercent('30');
                            }
                          }}
                          className={`py-2 px-3 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            advanceType === 'PERCENT'
                              ? 'bg-[#065f46] text-white border-[#065f46] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Percentage (%)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdvanceType('FIXED');
                            if (!advancePercent || Number(advancePercent) <= 100) {
                              setAdvancePercent('200');
                            }
                          }}
                          className={`py-2 px-3 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            advanceType === 'FIXED'
                              ? 'bg-[#065f46] text-white border-[#065f46] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Fixed Amount (₹)
                        </button>
                      </div>

                      {advanceType === 'PERCENT' ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {['20', '30', '50', '100'].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setAdvancePercent(pct)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                advancePercent === pct
                                  ? 'bg-[#065f46] text-white border-[#065f46]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                          <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus-within:border-emerald-600">
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={advancePercent}
                              onChange={(e) => setAdvancePercent(e.target.value)}
                              className="w-12 text-xs font-bold text-slate-900 bg-transparent focus:outline-none text-center"
                            />
                            <span className="text-[11px] font-bold text-slate-400">%</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {['200', '300', '500'].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setAdvancePercent(amt)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                advancePercent === amt
                                  ? 'bg-[#065f46] text-white border-[#065f46]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              ₹{amt}
                            </button>
                          ))}
                          <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus-within:border-emerald-600">
                            <span className="text-[11px] font-bold text-slate-400 mr-1">₹</span>
                            <input
                              type="number"
                              min={1}
                              value={advancePercent}
                              onChange={(e) => setAdvancePercent(e.target.value)}
                              placeholder="200"
                              className="w-16 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Custom UPI QR Upload (Optional) */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                    UPI Payment QR Code (Optional)
                  </label>
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleWizardQrUpload}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden flex-shrink-0">
                      {qrImageUrl ? (
                        <img src={qrImageUrl} alt="UPI QR" className="w-full h-full object-contain" />
                      ) : (
                        <QrCode className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <p className="text-[11px] text-slate-500 leading-tight">
                        {qrImageUrl
                          ? 'Custom QR uploaded. Players will scan this at checkout.'
                          : 'Upload your GPay / PhonePe / Paytm QR image, or we will auto-generate one from your UPI ID.'}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => qrFileInputRef.current?.click()}
                          disabled={isUploadingQr}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {isUploadingQr ? 'Uploading...' : qrImageUrl ? 'Change QR' : 'Upload QR Image'}
                        </button>
                        {qrImageUrl && (
                          <button
                            type="button"
                            onClick={handleRemoveWizardQr}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {qrUploadError && (
                        <p className="text-[11px] font-bold text-rose-600">{qrUploadError}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {step5Error && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>{step5Error}</span>
            </div>
          )}

          {/* Final Action Row */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCurrentStep(4)}
              className="py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs text-center flex items-center justify-center space-x-1 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back: Photos</span>
            </button>

            <button
              type="button"
              disabled={isSaving || isUploadingQr}
              onClick={() => handleSaveGround(false)}
              className="col-span-2 py-3.5 rounded-2xl bg-[#065f46] hover:bg-[#044e3a] disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.99] text-white text-xs font-bold flex items-center justify-center space-x-2 cursor-pointer shadow-lg shadow-emerald-900/20 transition-all"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 text-emerald-300 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              )}
              <span>
                {isSaving
                  ? 'Saving Ground...'
                  : isEditingExisting
                  ? '💾 Confirm & Save Ground Details'
                  : '🚀 Confirm & Publish Ground Live!'}
              </span>
            </button>
          </div>

        </div>
      )}

      {/* Custom Pitch Delete Confirmation Modal */}
      {pitchIndexToDelete !== null && pitches[pitchIndexToDelete] && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setPitchIndexToDelete(null)}
        >
          <div 
            className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-slate-100 space-y-4 animate-in zoom-in-95 duration-200 relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Close Icon */}
            <button
              type="button"
              onClick={() => setPitchIndexToDelete(null)}
              className="absolute top-4 right-4 w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Warning Trash Icon Badge */}
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 shadow-inner mx-auto mt-1">
              <Trash2 className="w-7 h-7 text-rose-600 animate-pulse" />
            </div>

            {/* Modal Heading & Subheading */}
            <div className="text-center space-y-1">
              <h3 className="text-base font-black text-slate-900">
                Delete Pitch / Box?
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                શું તમે આ બોક્સ કાઢી નાખવા માંગો છો?
              </p>
            </div>

            {/* Target Pitch Preview Card */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span className="text-base">🏏</span>
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {pitches[pitchIndexToDelete].name || `Pitch #${pitchIndexToDelete + 1}`}
                    </div>
                    <div className="text-[10px] text-slate-500 font-medium">
                      {pitches[pitchIndexToDelete].type} • {pitches[pitchIndexToDelete].squadFormat}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700">
                  Pitch #{pitchIndexToDelete + 1}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-600">
                <span>Size: <strong className="text-slate-900">{pitches[pitchIndexToDelete].widthFt} × {pitches[pitchIndexToDelete].lengthFt} ft</strong></span>
                <span>Rate: <strong className="text-emerald-700 font-bold">₹{pitches[pitchIndexToDelete].primeRate || pitches[pitchIndexToDelete].dayRate}/hr</strong></span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 text-[11px] text-amber-800 flex items-start space-x-2">
              <span className="text-sm flex-shrink-0">⚠️</span>
              <p className="leading-snug">
                This action cannot be undone. All configured dimensions, rates, and slots for this box will be removed.
              </p>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPitchIndexToDelete(null)}
                className="py-3 px-4 rounded-2xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 active:scale-95 transition-all text-center cursor-pointer"
              >
                Cancel (રદ કરો)
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePitch}
                className="py-3 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center space-x-1.5 shadow-lg shadow-rose-600/25 transition-all cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Yes, Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox / Preview Modal */}
      {previewPhotoIndex !== null && galleryImages[previewPhotoIndex] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setPreviewPhotoIndex(null)}
        >
          <div
            className="relative max-w-lg w-full flex flex-col items-center space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Controls Bar */}
            <div className="w-full flex items-center justify-between text-white px-1">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-slate-300">
                  Photo {previewPhotoIndex + 1} of {galleryImages.length}
                </span>
                {previewPhotoIndex === 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider">
                    ★ Main Cover
                  </span>
                )}
              </div>

              <div className="flex items-center space-x-2">
                {previewPhotoIndex !== 0 && (
                  <button
                    type="button"
                    onClick={() => handleSetCoverPhoto(previewPhotoIndex)}
                    className="px-2.5 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
                  >
                    <span>★ Make Cover</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const idxToRemove = previewPhotoIndex;
                    handleRemovePhoto(idxToRemove);
                    if (galleryImages.length <= 1) {
                      setPreviewPhotoIndex(null);
                    } else {
                      setPreviewPhotoIndex(Math.max(0, idxToRemove - 1));
                    }
                  }}
                  className="p-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 transition-colors cursor-pointer"
                  title="Delete Photo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewPhotoIndex(null)}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Close Preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Main Image Display with Side Navigation */}
            <div className="relative w-full flex items-center justify-center">
              {/* Prev Button */}
              {galleryImages.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewPhotoIndex((prev) =>
                      prev !== null && prev > 0 ? prev - 1 : galleryImages.length - 1
                    )
                  }
                  className="absolute left-2 z-10 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center border border-white/20 backdrop-blur-sm transition-all cursor-pointer shadow-lg"
                  aria-label="Previous Photo"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {/* High-res Image Preview */}
              <div className="max-h-[70vh] max-w-full overflow-hidden rounded-3xl border border-white/15 bg-black/40 flex items-center justify-center shadow-2xl">
                <img
                  src={galleryImages[previewPhotoIndex]}
                  alt={`Turf Photo ${previewPhotoIndex + 1}`}
                  className="max-h-[70vh] w-auto max-w-full object-contain select-none"
                />
              </div>

              {/* Next Button */}
              {galleryImages.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewPhotoIndex((prev) =>
                      prev !== null && prev < galleryImages.length - 1 ? prev + 1 : 0
                    )
                  }
                  className="absolute right-2 z-10 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center border border-white/20 backdrop-blur-sm transition-all cursor-pointer shadow-lg"
                  aria-label="Next Photo"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Bottom Dots Indicator */}
            {galleryImages.length > 1 && (
              <div className="flex items-center space-x-1.5 pt-1">
                {galleryImages.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setPreviewPhotoIndex(i)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      i === previewPhotoIndex
                        ? 'w-6 bg-emerald-400'
                        : 'w-1.5 bg-white/40 hover:bg-white/70'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Toast Warning if trying to delete the only remaining box */}
      {deleteWarningToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 backdrop-blur text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-800 flex items-center space-x-2.5 text-xs font-semibold animate-in fade-in slide-in-from-bottom-4">
          <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>{deleteWarningToast}</span>
        </div>
      )}

      {/* Unsaved Changes Confirmation Modal */}
      {showLeaveConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-black text-slate-900">
                {isEditingExisting ? 'Discard unsaved changes?' : 'Save your progress before leaving?'}
              </h3>
              <p className="text-xs text-slate-500">
                {isEditingExisting
                  ? 'You have unsaved edits to your ground details. If you leave now, your changes will not be saved.'
                  : 'You have unsaved ground setup data. Save it as a draft to continue later, or discard and reset the form.'}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {!isEditingExisting && (
                <button
                  type="button"
                  onClick={() => {
                    saveWizardDraft();
                    // Clear in-memory ref so pagehide does not delete photos preserved in the localStorage draft
                    sessionUploadedUrlsRef.current.clear();
                    setHasUnsavedOwnerDraft(false);
                    const dest = pendingNavHref || '/owner?tab=turf';
                    clearPendingNavHref();
                    setShowLeaveConfirmModal(false);
                    setViewMode('OVERVIEW');
                    if (dest === '__BROWSER_BACK__') {
                      router.replace(existingGround ? '/owner?tab=dashboard' : '/owner?tab=turf');
                    } else {
                      router.push(dest);
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold"
                >
                  Save Draft &amp; Exit
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  cleanupUnsavedSessionUploads();
                  if (isEditingExisting && existingGround) {
                    populateFormWithGround(existingGround);
                  } else {
                    if (typeof window !== 'undefined') {
                      localStorage.removeItem(draftStorageKey);
                    }
                    resetWizardForm();
                  }
                  setHasUnsavedOwnerDraft(false);
                  const dest = pendingNavHref || (existingGround ? '/owner?tab=dashboard' : '/owner?tab=turf');
                  clearPendingNavHref();
                  setShowLeaveConfirmModal(false);
                  setViewMode('OVERVIEW');
                  if (dest === '__BROWSER_BACK__') {
                    window.history.go(-2);
                  } else {
                    router.push(dest);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold"
              >
                {isEditingExisting ? 'Discard Changes & Exit' : 'Discard & Reset Data'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPendingNavHref();
                  setShowLeaveConfirmModal(false);
                }}
                className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Keep Editing
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default function OwnerGroundRegistrationPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto px-4 py-12 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
        </div>
      }
    >
      <OwnerGroundRegistrationContent />
    </Suspense>
  );
}
