"use client";

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp } from '@/context/AppContext';
import { 
  Camera, 
  Loader2,
  Trash2,
  User as UserIcon,
  MapPin, 
  Phone, 
  Check, 
  ChevronRight, 
  Users, 
  MessageSquare, 
  Save, 
  Edit3,
  CheckCircle2,
  LogOut,
  LogIn,
  Building2,
  LayoutDashboard,
  CalendarDays,
  ClipboardList,
  QrCode,
  ArrowRight
} from 'lucide-react';
import { PlayingRole, SkillLevel } from '@/types';

export default function ProfilePage() {
  const router = useRouter();
  const { currentUser, setCurrentUser, isAuthenticated, logout, grounds, updateGround, localities, availableRoles, teams } = useApp();

  const isOwner = currentUser.role === 'OWNER';
  const isAdmin = currentUser.role === 'ADMIN';
  const existingGround = grounds.find(
    (g) => g.ownerId === currentUser.id || (currentUser.phone && g.ownerPhone === currentUser.phone)
  );

  const [name, setName] = useState(currentUser.name || '');
  const [homeArea, setHomeArea] = useState(currentUser.homeArea || '');
  const [city, setCity] = useState(currentUser.city || 'Surat');
  const [playingRole, setPlayingRole] = useState<PlayingRole>(currentUser.playingRole || 'ALL_ROUNDER');
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(currentUser.skillLevel || 'INTERMEDIATE');
  const [showPhoneToCaptains, setShowPhoneToCaptains] = useState(true);

  const [savedSuccess, setSavedSuccess] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isEditingOwner, setIsEditingOwner] = useState(false);
  const [isEditingUpi, setIsEditingUpi] = useState(false);
  const [upiIdInput, setUpiIdInput] = useState(existingGround?.paymentSettings?.upiId || '');
  const [advanceTypeInput, setAdvanceTypeInput] = useState<'PERCENT' | 'FIXED'>(
    existingGround?.paymentSettings?.advanceType === 'FIXED' ? 'FIXED' : 'PERCENT'
  );
  const [advancePercentInput, setAdvancePercentInput] = useState<number>(existingGround?.paymentSettings?.advanceValue ?? 30);
  const [qrImageUrlInput, setQrImageUrlInput] = useState<string>(existingGround?.paymentSettings?.qrImageUrl || '');
  const [uploadingQr, setUploadingQr] = useState(false);
  const [upiError, setUpiError] = useState<string | null>(null);
  const [upiSavedSuccess, setUpiSavedSuccess] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrFileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (currentUser) {
      setName(currentUser.name || '');
      setHomeArea(currentUser.homeArea || '');
      setCity(currentUser.city || 'Surat');
      setPlayingRole(currentUser.playingRole || 'ALL_ROUNDER');
      setSkillLevel(currentUser.skillLevel || 'INTERMEDIATE');
    }
    if (existingGround) {
      setUpiIdInput(existingGround.paymentSettings?.upiId || '');
      setAdvanceTypeInput(existingGround.paymentSettings?.advanceType === 'FIXED' ? 'FIXED' : 'PERCENT');
      setAdvancePercentInput(existingGround.paymentSettings?.advanceValue ?? 30);
      setQrImageUrlInput(existingGround.paymentSettings?.qrImageUrl || '');
    }
  }, [currentUser, existingGround]);

  const myTeams = teams.filter(
    (t) =>
      t.captainId === currentUser.id ||
      t.members?.some((m) => m.userId === currentUser.id || (currentUser.phone && m.phone === currentUser.phone))
  );

  const profileCompletion = Math.min(
    100,
    (name.trim() ? 20 : 0) +
      (currentUser.phone ? 20 : 0) +
      (homeArea.trim() ? 20 : 0) +
      (currentUser.photoUrl ? 20 : 0) +
      (playingRole ? 10 : 0) +
      (skillLevel ? 10 : 0)
  );

  const compressImageToDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image format.'));
        img.onload = () => {
          const maxDim = 400;
          let { width, height } = img;
          if (width > height && width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Could not initialize image processor.'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please select a valid image file (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError('Image size must be under 10 MB.');
      return;
    }

    setUploadingPhoto(true);
    try {
      const compressedDataUrl = await compressImageToDataUrl(file);
      setCurrentUser({
        ...currentUser,
        photoUrl: compressedDataUrl,
      });

      if (isAuthenticated) {
        await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoUrl: compressedDataUrl }),
        });
      }

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: any) {
      setPhotoError(err?.message || 'Failed to upload photo. Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoError(null);
    setUploadingPhoto(true);
    try {
      setCurrentUser({
        ...currentUser,
        photoUrl: undefined,
      });
      if (isAuthenticated) {
        await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoUrl: null }),
        });
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim() || currentUser.name;
    const cleanArea = homeArea.trim();
    const cleanCity = city.trim() || 'Surat';
    setCurrentUser({
      ...currentUser,
      name: cleanName,
      homeArea: cleanArea,
      city: cleanCity,
      playingRole,
      skillLevel,
    });
    if (isAuthenticated) {
      try {
        await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            homeArea: cleanArea,
            city: cleanCity,
            playingRole,
            skillLevel,
          }),
        });
      } catch (e) {}
    }
    setIsEditing(false);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleCancelEdit = () => {
    setName(currentUser.name || '');
    setHomeArea(currentUser.homeArea || '');
    setCity(currentUser.city || 'Surat');
    setPlayingRole(currentUser.playingRole || 'ALL_ROUNDER');
    setSkillLevel(currentUser.skillLevel || 'INTERMEDIATE');
    setIsEditing(false);
  };

  const handleSaveOwnerProfile = async () => {
    const cleanName = name.trim() || currentUser.name;
    const cleanCity = city.trim() || 'Surat';
    setCurrentUser({
      ...currentUser,
      name: cleanName,
      city: cleanCity,
    });
    if (isAuthenticated) {
      try {
        await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: cleanName, city: cleanCity }),
        });
      } catch (e) {}
    }
    setIsEditingOwner(false);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUpiError(null);
    const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
    if (!isImage) {
      setUpiError('Please select a valid QR image file (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUpiError('QR image size must be under 10 MB.');
      return;
    }

    setUploadingQr(true);
    try {
      const compressedQr = await compressImageToDataUrl(file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl: compressedQr }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data.url) {
        throw new Error(data?.message || 'Failed to upload QR image.');
      }
      setQrImageUrlInput(data.url);
    } catch (err: any) {
      setUpiError(err?.message || 'Failed to upload QR image.');
    } finally {
      setUploadingQr(false);
    }
  };

  const handleSaveUpiSettings = async () => {
    const cleanUpi = upiIdInput.trim();
    if (!cleanUpi || !/^[\w.\-_]{2,256}@[a-zA-Z0-9]{2,64}$/.test(cleanUpi)) {
      setUpiError('Please enter a valid UPI ID (e.g. name@okaxis).');
      return;
    }
    const rawAdv = Number(advancePercentInput);
    if (!Number.isFinite(rawAdv) || rawAdv < 0 || (advanceTypeInput === 'PERCENT' && rawAdv > 100)) {
      setUpiError(
        advanceTypeInput === 'PERCENT'
          ? 'Advance percentage must be between 0% and 100%.'
          : 'Fixed advance amount must be ₹0 or greater.'
      );
      return;
    }
    const normalizedAdvance = Math.round(rawAdv);
    setUpiError(null);
    const nextPaymentSettings = {
      ...(existingGround?.paymentSettings || {
        upiName: currentUser.name,
        advanceEnabled: true,
        refundTiers: [
          { hoursBefore: 12, refundPercent: 30 },
          { hoursBefore: 3, refundPercent: 20 },
          { hoursBefore: 0, refundPercent: 0 },
        ],
      }),
      upiId: cleanUpi,
      advanceEnabled: normalizedAdvance > 0,
      advanceType: advanceTypeInput,
      advanceValue: normalizedAdvance,
      qrImageUrl: qrImageUrlInput.trim(),
    };

    if (isAuthenticated) {
      try {
        await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentSettings: nextPaymentSettings }),
        });
      } catch (e) {}
    }

    if (existingGround) {
      updateGround(existingGround.id, {
        paymentSettings: nextPaymentSettings,
      });
    }
    setIsEditingUpi(false);
    setUpiSavedSuccess(true);
    setTimeout(() => setUpiSavedSuccess(false), 3000);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout();
    router.push('/login');
  };

  // =========================================================================
  // VIEW A: DEDICATED TURF OWNER BUSINESS PROFILE
  // =========================================================================
  if (isOwner) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-5 pb-28 md:pb-10 animate-in fade-in">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handlePhotoUpload}
          className="hidden"
        />
        
        {/* Owner Business Header Card */}
        <div className="rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-white p-5 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full blur-xl -mr-10 -mt-10 pointer-events-none" />
          
          <div className="flex items-start justify-between gap-3 relative z-10">
            <div className="flex items-center space-x-3.5 min-w-0">
              <div className="relative flex-shrink-0">
                <div
                  onClick={() => isEditingOwner && fileInputRef.current?.click()}
                  className={`w-16 h-16 rounded-2xl overflow-hidden ring-2 ring-emerald-400/40 shadow-md bg-emerald-950 flex items-center justify-center ${
                    isEditingOwner ? 'cursor-pointer' : ''
                  }`}
                >
                  {currentUser.photoUrl ? (
                    <img
                      src={currentUser.photoUrl}
                      alt={currentUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserIcon className="w-7 h-7 text-emerald-200" />
                  )}
                </div>
                {isEditingOwner && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingPhoto}
                    title="Upload Profile Photo"
                    className="absolute -bottom-1.5 -right-1.5 p-1.5 rounded-full bg-[#ff6813] text-white shadow-md hover:scale-105 transition-transform cursor-pointer disabled:opacity-60"
                  >
                    {uploadingPhoto ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3" />}
                  </button>
                )}
              </div>

              <div className="min-w-0">
                <div className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-700/60 border border-emerald-500/30 text-[10px] font-black text-emerald-200 mb-1">
                  <span>👑 Verified Turf Owner</span>
                </div>
                <h2 className="text-base font-black tracking-tight truncate">{currentUser.name}</h2>
                <p className="text-xs text-emerald-100/90 font-medium">+91 {currentUser.phone} • {currentUser.city || 'Surat'}</p>
              </div>
            </div>

            {!isEditingOwner ? (
              <button
                type="button"
                onClick={() => setIsEditingOwner(true)}
                className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 transition-all cursor-pointer flex-shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setName(currentUser.name || '');
                  setCity(currentUser.city || 'Surat');
                  setIsEditingOwner(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 transition-all cursor-pointer flex-shrink-0"
              >
                Cancel
              </button>
            )}
          </div>

          {isEditingOwner && (
            <div className="mt-4 pt-3 border-t border-emerald-700/60 space-y-3 relative z-10">
              {currentUser.photoUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  disabled={uploadingPhoto}
                  className="text-[11px] font-bold text-rose-200 hover:text-white bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 rounded-full border border-rose-300/30 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove Photo</span>
                </button>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-emerald-200 uppercase tracking-wider mb-1">
                    Owner Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full text-xs font-bold text-slate-900 bg-white rounded-xl px-3 py-2 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-emerald-200 uppercase tracking-wider mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Surat"
                    className="w-full text-xs font-bold text-slate-900 bg-white rounded-xl px-3 py-2 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleSaveOwnerProfile}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#ff6813] hover:bg-[#e55a0d] text-white text-xs font-black flex items-center justify-center space-x-1.5 shadow-md cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Owner Profile</span>
              </button>
            </div>
          )}

          {savedSuccess && (
            <div className="mt-3 p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-400/30 text-emerald-100 text-xs font-bold flex items-center space-x-1.5 relative z-10">
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              <span>Owner profile updated successfully!</span>
            </div>
          )}

          {/* Turf Venue Info */}
          {existingGround && (
            <div className="mt-4 pt-3 border-t border-emerald-700/60 flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] text-emerald-300 font-bold uppercase tracking-wider block">Managing Venue</span>
                <span className="font-extrabold text-white text-sm">{existingGround.name}</span>
                <span className="text-[11px] text-emerald-200/80 block">{existingGround.area}, Surat</span>
              </div>

              <Link
                href="/owner?tab=turf"
                className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold text-xs border border-white/20 transition-all flex items-center space-x-1"
              >
                <span>Edit Turf</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>

        {/* 2. Operations & Management Suite Shortcuts */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-900 block">Turf Operations & Management</label>

          <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100 shadow-sm overflow-hidden text-xs">
            
            <Link
              href="/owner?tab=dashboard"
              className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#065f46] flex items-center justify-center">
                  <LayoutDashboard className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Revenue & Operations Dashboard</div>
                  <div className="text-[10px] text-slate-500">Today's collection, matches count, and metrics</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>

            <Link
              href="/owner?tab=slots"
              className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Interactive Slot Manager</div>
                  <div className="text-[10px] text-slate-500">Lock slots for maintenance or book walk-ins</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>

            <Link
              href="/owner?tab=bookings"
              className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Bookings & History Center</div>
                  <div className="text-[10px] text-slate-500">Date-wise logs, customer phone, pending balance</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>

            <Link
              href="/owner?tab=turf"
              className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Ground Setup & Rates</div>
                  <div className="text-[10px] text-slate-500">Edit Box prices, floodlights, refund policy & UPI QR</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>

          </div>
        </div>

        {/* 3. Direct UPI Settlement Status Card */}
        {existingGround && (
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 flex items-center space-x-1.5">
                <QrCode className="w-4 h-4 text-emerald-600" />
                <span>Direct UPI Settlement</span>
              </span>
              <div className="flex items-center space-x-2">
                {existingGround.paymentSettings?.upiId ? (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Active & Verified
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                    Not Configured
                  </span>
                )}
                {!isEditingUpi ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUpiIdInput(existingGround.paymentSettings?.upiId || '');
                      setAdvanceTypeInput(existingGround.paymentSettings?.advanceType === 'FIXED' ? 'FIXED' : 'PERCENT');
                      setAdvancePercentInput(existingGround.paymentSettings?.advanceValue ?? 30);
                      setQrImageUrlInput(existingGround.paymentSettings?.qrImageUrl || '');
                      setUpiError(null);
                      setIsEditingUpi(true);
                    }}
                    className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingUpi(false);
                      setUpiError(null);
                    }}
                    className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>

            {isEditingUpi ? (
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Linked UPI ID
                  </label>
                  <input
                    type="text"
                    value={upiIdInput}
                    onChange={(e) => setUpiIdInput(e.target.value)}
                    placeholder="e.g. yourturf@okhdfcbank"
                    className="w-full text-xs font-bold text-slate-900 bg-white border border-slate-200 focus:border-emerald-600 rounded-xl px-3 py-2 focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Advance Type &amp; Amount
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAdvanceTypeInput('PERCENT');
                        if (advancePercentInput > 100 || advancePercentInput <= 0) {
                          setAdvancePercentInput(30);
                        }
                      }}
                      className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        advanceTypeInput === 'PERCENT'
                          ? 'bg-[#065f46] text-white border-[#065f46]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Percentage (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdvanceTypeInput('FIXED');
                        if (advancePercentInput <= 100) {
                          setAdvancePercentInput(200);
                        }
                      }}
                      className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        advanceTypeInput === 'FIXED'
                          ? 'bg-[#065f46] text-white border-[#065f46]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Fixed Amount (₹)
                    </button>
                  </div>

                  {advanceTypeInput === 'PERCENT' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[20, 30, 50, 100, 0].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setAdvancePercentInput(pct)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            advancePercentInput === pct
                              ? 'bg-[#065f46] text-white border-[#065f46]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {pct === 0 ? '0% (No Adv)' : `${pct}%`}
                        </button>
                      ))}
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={advancePercentInput}
                        onChange={(e) => setAdvancePercentInput(Number(e.target.value))}
                        className="w-20 text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[200, 300, 500, 0].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setAdvancePercentInput(amt)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            advancePercentInput === amt
                              ? 'bg-[#065f46] text-white border-[#065f46]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {amt === 0 ? '₹0 (No Adv)' : `₹${amt}`}
                        </button>
                      ))}
                      <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus-within:border-emerald-600">
                        <span className="text-[11px] font-bold text-slate-400 mr-1">₹</span>
                        <input
                          type="number"
                          min={0}
                          value={advancePercentInput}
                          onChange={(e) => setAdvancePercentInput(Number(e.target.value))}
                          className="w-16 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    UPI Payment QR Code (Optional)
                  </label>
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleQrUpload}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-slate-200">
                    <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden flex-shrink-0">
                      {qrImageUrlInput ? (
                        <img src={qrImageUrlInput} alt="UPI QR" className="w-full h-full object-contain" />
                      ) : (
                        <QrCode className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <p className="text-[11px] text-slate-500 leading-tight">
                        Upload your GPay / PhonePe / Paytm QR image for players to scan at checkout.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => qrFileInputRef.current?.click()}
                          disabled={uploadingQr}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {uploadingQr ? 'Processing...' : qrImageUrlInput ? 'Change QR' : 'Upload QR Image'}
                        </button>
                        {qrImageUrlInput && (
                          <button
                            type="button"
                            onClick={() => setQrImageUrlInput('')}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {upiError && (
                  <p className="text-[11px] font-semibold text-rose-600">{upiError}</p>
                )}

                <button
                  type="button"
                  onClick={handleSaveUpiSettings}
                  className="w-full py-2.5 rounded-xl bg-[#065f46] hover:bg-[#047857] text-white font-bold text-xs flex items-center justify-center space-x-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save UPI Settlement</span>
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Linked UPI ID:</span>
                  <span className="font-bold text-slate-900">{existingGround.paymentSettings?.upiId || 'Not configured'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Advance Required:</span>
                  <span className="font-bold text-[#065f46]">
                    {existingGround.paymentSettings?.advanceEnabled && (existingGround.paymentSettings?.advanceValue ?? 0) > 0
                      ? existingGround.paymentSettings?.advanceType === 'FIXED'
                        ? `₹${existingGround.paymentSettings?.advanceValue ?? 0} Fixed (Instant UPI)`
                        : `${existingGround.paymentSettings?.advanceValue ?? 0}% (Instant UPI)`
                      : 'No Advance Required'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-slate-500">Custom QR Image:</span>
                  {existingGround.paymentSettings?.qrImageUrl ? (
                    <span className="font-bold text-emerald-700">Uploaded ✓</span>
                  ) : (
                    <span className="text-slate-400 font-medium">Auto-generated from UPI ID</span>
                  )}
                </div>
              </div>
            )}

            {upiSavedSuccess && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center space-x-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Direct UPI settlement settings updated!</span>
              </div>
            )}
          </div>
        )}

        {/* 4. Suggestion to also create a Player account (only if not created yet) */}
        {!availableRoles.includes('PLAYER') && (
          <div className="p-4 rounded-3xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-white border border-emerald-200 flex items-center justify-center text-lg shadow-xs flex-shrink-0">
                🏏
              </div>
              <div>
                <h4 className="text-xs font-black text-slate-900">Want to play & book turfs as a Player?</h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Create a Player account with your same phone number and switch anytime.
                </p>
              </div>
            </div>
            <Link
              href={`/signup?role=PLAYER&phone=${encodeURIComponent(currentUser.phone || '')}&name=${encodeURIComponent(currentUser.name || '')}`}
              className="px-4 py-2.5 rounded-xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold flex items-center justify-center space-x-1.5 shadow-sm transition-colors flex-shrink-0"
            >
              <span>Register as Player</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* 5. Support & Logout */}
        <div className="space-y-2">
          <a
            href="https://wa.me/919825084721"
            target="_blank"
            rel="noreferrer"
            className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between hover:bg-slate-50 text-xs shadow-sm transition-colors"
          >
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900">Owner WhatsApp Support</div>
                <div className="text-[10px] text-slate-500">Assistance for slot conflicts, billing & queries</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </a>

          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full py-3.5 rounded-2xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs flex items-center justify-center space-x-2 shadow-sm transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{loggingOut ? 'Logging Out...' : 'Log Out of BoxKhel'}</span>
          </button>
        </div>

      </div>
    );
  }

  // =========================================================================
  // VIEW B: ADMIN ACCOUNT PROFILE
  // =========================================================================
  if (isAdmin) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-5 pb-28 md:pb-10 animate-in fade-in">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handlePhotoUpload}
          className="hidden"
        />

        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-rose-950 text-white p-5 shadow-xl relative overflow-hidden">
          <div className="flex items-center space-x-3.5 relative z-10">
            <div className="relative flex-shrink-0">
              <div className="w-16 h-16 rounded-2xl overflow-hidden ring-2 ring-rose-400/40 shadow-md bg-slate-900 flex items-center justify-center">
                {currentUser.photoUrl ? (
                  <img
                    src={currentUser.photoUrl}
                    alt={currentUser.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-7 h-7 text-rose-200" />
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto}
                title="Upload Profile Photo"
                className="absolute -bottom-1.5 -right-1.5 p-1.5 rounded-full bg-[#ff6813] text-white shadow-md hover:scale-105 transition-transform cursor-pointer disabled:opacity-60"
              >
                {uploadingPhoto ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3" />}
              </button>
            </div>
            <div>
              <div className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/30 text-[10px] font-black text-rose-200 mb-1">
                <span>🛡️ Platform Administrator</span>
              </div>
              <h2 className="text-base font-black tracking-tight">{currentUser.name}</h2>
              <p className="text-xs text-slate-300 font-medium">+91 {currentUser.phone}</p>
            </div>
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100 shadow-sm overflow-hidden text-xs">
          <Link href="/admin?tab=GROUNDS" className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900">Ground Verification & Onboarding</div>
                <div className="text-[10px] text-slate-500">Verify turfs, onboard owners, manage ground status</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>

          <Link href="/admin?tab=METRICS" className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <LayoutDashboard className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900">Platform Revenue & Commission</div>
                <div className="text-[10px] text-slate-500">View GMV, commissions, and platform ledger</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>

          <Link href="/admin?tab=AUDIT_LOGS" className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900">System Audit Logs</div>
                <div className="text-[10px] text-slate-500">Track all administrative actions and approvals</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>
        </div>

        {isAuthenticated && (
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full py-3.5 rounded-2xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs flex items-center justify-center space-x-2 shadow-sm transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{loggingOut ? 'Logging Out...' : 'Log Out of BoxKhel'}</span>
          </button>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW C: PLAYER PROFILE SETUP
  // =========================================================================
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-5 pb-28 md:pb-10 animate-in fade-in">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
      />
      
      {/* Guest Login Banner if not authenticated */}
      {!isAuthenticated && (
        <div className="p-4 rounded-3xl bg-amber-50 border border-amber-200 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-xs font-bold text-slate-900">You are browsing as Guest</div>
            <div className="text-[10px] text-slate-500">Sign in to save matches and receive WhatsApp alerts</div>
          </div>
          <Link
            href="/login"
            className="px-3.5 py-2 stitch-btn-orange text-xs flex items-center space-x-1 flex-shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </Link>
        </div>
      )}

      {/* 1. Progress Header */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-sm font-black text-slate-900">
            <span>Player Profile</span>
            {isEditing ? (
              <span className="text-[10px] font-bold text-orange-700 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200">
                Editing Mode
              </span>
            ) : (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                ● {profileCompletion}% Completed
              </span>
            )}
          </div>
          {!isEditing ? (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#065f46] hover:bg-[#047857] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>

        {/* Progress Bar */}
        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#065f46] rounded-full transition-all duration-300"
            style={{ width: `${profileCompletion}%` }}
          />
        </div>
      </div>

      {/* 2. Profile Photo & Name Card */}
      <div className="rounded-3xl bg-white border border-slate-200 p-5 text-center shadow-sm relative overflow-hidden">
        <div className="relative inline-block mx-auto mb-3">
          <div
            onClick={() => isEditing && fileInputRef.current?.click()}
            className={`w-24 h-24 rounded-full overflow-hidden ring-4 ring-emerald-500/20 shadow-md relative bg-slate-100 flex items-center justify-center ${
              isEditing ? 'cursor-pointer group' : ''
            }`}
            title={isEditing ? 'Click to change profile photo' : undefined}
          >
            {currentUser.photoUrl ? (
              <img
                src={currentUser.photoUrl}
                alt={currentUser.name}
                className={`w-full h-full object-cover ${isEditing ? 'group-hover:opacity-90 transition-opacity' : ''}`}
              />
            ) : (
              <UserIcon className={`w-10 h-10 text-slate-400 ${isEditing ? 'group-hover:text-emerald-700 transition-colors' : ''}`} />
            )}
          </div>
          {isEditing && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingPhoto}
              title="Upload Profile Photo"
              className="absolute bottom-0 right-0 p-2 rounded-full bg-[#ff6813] text-white shadow-md hover:scale-105 transition-transform cursor-pointer disabled:opacity-60"
            >
              {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {isEditing && currentUser.photoUrl && (
          <div className="flex items-center justify-center mb-2">
            <button
              type="button"
              onClick={handleRemovePhoto}
              disabled={uploadingPhoto}
              className="text-[11px] font-bold text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-full border border-rose-200 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Remove Photo</span>
            </button>
          </div>
        )}

        {photoError && (
          <p className="text-[11px] font-semibold text-rose-600 mb-2">{photoError}</p>
        )}

        {isEditing ? (
          <div className="max-w-xs mx-auto mt-1">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              className="w-full text-center text-base font-black text-slate-900 bg-slate-50 border border-emerald-300 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        ) : (
          <h2 className="text-lg font-black text-slate-900">{name}</h2>
        )}
        <div className="text-xs text-slate-500 font-medium mt-0.5">{currentUser.phone}</div>
        {isEditing ? (
          <div className="max-w-sm mx-auto mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Area / Address
              </label>
              <input
                type="text"
                list="profile-area-options"
                value={homeArea}
                onChange={(e) => setHomeArea(e.target.value)}
                placeholder="e.g. Mota Varachha"
                className="w-full text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 focus:border-emerald-500 rounded-xl px-3 py-2 focus:outline-none"
              />
              <datalist id="profile-area-options">
                {localities.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                City
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Surat"
                className="w-full text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 focus:border-emerald-500 rounded-xl px-3 py-2 focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="inline-flex items-center space-x-1 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold mt-2">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            <span>{homeArea}, {city}</span>
          </div>
        )}
      </div>

      {/* 3. Playing Role */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-bold text-slate-900">Playing Role</label>
          <span className="text-[10px] text-slate-400">Primary on field</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { key: 'ALL_ROUNDER', label: 'All-rounder' },
            { key: 'BATSMAN', label: 'Batsman' },
            { key: 'BOWLER', label: 'Fast Bowler' },
            { key: 'BOWLER_SPIN', label: 'Spin Bowler' },
            { key: 'WICKET_KEEPER', label: 'Wicketkeeper' },
          ].map((r) => {
            const isSelected = playingRole === r.key || (r.key === 'BOWLER' && playingRole === 'BOWLER');
            return (
              <button
                key={r.key}
                type="button"
                disabled={!isEditing}
                onClick={() => isEditing && setPlayingRole(r.key as PlayingRole)}
                className={`px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center space-x-1.5 transition-all ${
                  isSelected
                    ? 'bg-[#065f46] text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700'
                } ${isEditing ? 'cursor-pointer hover:opacity-95' : 'cursor-default opacity-90'}`}
              >
                {isSelected && <Check className="w-3.5 h-3.5" />}
                <span>{r.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Skill Level */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-bold text-slate-900">Skill Level</label>
          <span className="text-[10px] text-slate-400">Match matchmaking</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { key: 'BEGINNER', label: 'Beginner' },
            { key: 'INTERMEDIATE', label: 'Intermediate' },
            { key: 'PRO', label: 'Pro / Club' },
          ].map((s) => {
            const isSelected = skillLevel === s.key || (s.key === 'PRO' && skillLevel === 'ADVANCED');
            return (
              <button
                key={s.key}
                type="button"
                disabled={!isEditing}
                onClick={() => isEditing && setSkillLevel(s.key as SkillLevel)}
                className={`py-2 rounded-2xl text-xs font-bold transition-all ${
                  isSelected
                    ? 'bg-[#065f46] text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700'
                } ${isEditing ? 'cursor-pointer hover:opacity-95' : 'cursor-default opacity-90'}`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Show phone toggle */}
      <div className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-xl bg-orange-50 text-[#ff6813] flex items-center justify-center">
            <Phone className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">Show phone number to captains</div>
            <div className="text-[10px] text-slate-400">
              Verified Surat captains can call you directly for urgent tournament or friendly slots.
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={!isEditing}
          onClick={() => isEditing && setShowPhoneToCaptains(!showPhoneToCaptains)}
          className={`w-12 h-6 rounded-full transition-colors relative flex items-center p-0.5 flex-shrink-0 ${
            showPhoneToCaptains ? 'bg-[#065f46]' : 'bg-slate-300'
          } ${isEditing ? 'cursor-pointer' : 'cursor-default opacity-75'}`}
        >
          <div
            className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
              showPhoneToCaptains ? 'translate-x-6' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* 6. Team & Account Management List */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-slate-900 mb-2">Team & Account Management</label>

        <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100 shadow-sm overflow-hidden text-xs">
          
          <Link href="/teams" className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900">My Teams</div>
                <div className="text-[10px] text-slate-500">
                  {myTeams.length > 0 ? myTeams.map((t) => t.name).join(', ') : 'No teams created or joined yet'}
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-1">
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                {myTeams.length} {myTeams.length === 1 ? 'Team' : 'Teams'}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          </Link>

          <a
            href="https://wa.me/919825084721"
            target="_blank"
            rel="noreferrer"
            className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900">Help & WhatsApp Support</div>
                <div className="text-[10px] text-slate-500">Instant resolution for slot & player disputes</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </a>

        </div>
      </div>

      {savedSuccess && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold text-center flex items-center justify-center space-x-1.5 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>Profile preferences updated successfully!</span>
        </div>
      )}

      {/* 9. Save / Cancel Buttons (Only in Edit Mode) */}
      {isEditing && (
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleCancelEdit}
            className="col-span-1 py-4 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-sm transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="col-span-2 py-4 stitch-btn-orange text-sm flex items-center justify-center space-x-2 shadow-lg cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Save & Update Profile</span>
          </button>
        </div>
      )}

      {/* 9.5 Suggestion to also create a Box Owner account (only if not created yet) */}
      {isAuthenticated && !availableRoles.includes('OWNER') && (
        <div className="p-4 rounded-3xl bg-gradient-to-r from-amber-50 to-orange-50 border border-orange-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-white border border-orange-200 flex items-center justify-center text-lg shadow-xs flex-shrink-0">
              👑
            </div>
            <div>
              <h4 className="text-xs font-black text-slate-900">Own a Box Cricket Turf?</h4>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Register as a Box Owner with your same phone number to list your turf & manage slots.
              </p>
            </div>
          </div>
          <Link
            href={`/signup?role=OWNER&phone=${encodeURIComponent(currentUser.phone || '')}&name=${encodeURIComponent(name || currentUser.name || '')}`}
            className="px-4 py-2.5 rounded-xl stitch-btn-orange text-xs flex items-center justify-center space-x-1.5 shadow-sm flex-shrink-0"
          >
            <span>Register as Box Owner</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* 10. Dedicated Logout Button */}
      {isAuthenticated && (
        <div className="pt-2">
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full py-3.5 rounded-2xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs flex items-center justify-center space-x-2 shadow-sm transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{loggingOut ? 'Logging Out...' : 'Log Out of BoxKhel'}</span>
          </button>
        </div>
      )}

    </div>
  );
}
