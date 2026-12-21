"use client";

import React, { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useApp } from '@/context/AppContext';
import { 
  Bell, 
  ChevronDown, 
  ArrowLeft, 
  Check,
  Home,
  Users,
  CalendarDays,
  Shield,
  LayoutDashboard,
  ClipboardList,
  Building2,
  User as UserIcon,
  ShieldAlert,
  Activity,
  FileText
} from 'lucide-react';

const HeaderContent: React.FC = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { 
    currentUser, 
    isAuthenticated,
    unreadCount,
    availableRoles,
    switchRole,
    localities,
    grounds,
    requestProtectedNavigation
  } = useApp();

  const [switchingRole, setSwitchingRole] = useState(false);

  const [showLocationMenu, setShowLocationMenu] = useState(false);
  const [selectedArea, setSelectedArea] = useState(() =>
    currentUser.homeArea ? `${currentUser.homeArea}, ${currentUser.city || 'Surat'}` : 'All Areas'
  );
  const locationMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (currentUser.homeArea) {
      setSelectedArea(`${currentUser.homeArea}, ${currentUser.city || 'Surat'}`);
    }
  }, [currentUser.homeArea, currentUser.city]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (locationMenuRef.current && !locationMenuRef.current.contains(e.target as Node)) {
        setShowLocationMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isDetailPage = pathname.startsWith('/ground/');
  const isOwnerPage = pathname === '/owner';
  const isAdminPage = pathname === '/admin';
  const isOwner = currentUser.role === 'OWNER';
  const isAdmin = currentUser.role === 'ADMIN';
  const ownerTab = searchParams.get('tab') || 'dashboard';
  const adminTab = searchParams.get('tab') || 'GROUNDS';

  const getHeaderTitle = () => {
    if (pathname.startsWith('/ground/')) return 'Turf Details';
    if (pathname === '/my-bookings') return 'My Bookings';
    if (pathname === '/find-players') return 'Find Players Hub';
    if (pathname === '/teams') return 'Teams & Challenges';
    if (pathname === '/profile') {
      if (isAdmin) return 'Admin Account';
      return isOwner ? 'Turf Business Profile' : 'Player Profile';
    }
    if (pathname === '/owner') return 'Turf Management Hub';
    if (pathname === '/admin') return 'Platform Command Center';
    return 'BoxKhel';
  };

  const desktopNavItems = isAdmin
    ? [
        { label: 'Grounds', href: '/admin?tab=GROUNDS', icon: Building2, isActive: pathname === '/admin' && (adminTab === 'GROUNDS' || !adminTab) },
        { label: 'Metrics', href: '/admin?tab=METRICS', icon: Activity, isActive: pathname === '/admin' && adminTab === 'METRICS' },
        { label: 'Audit Logs', href: '/admin?tab=AUDIT_LOGS', icon: FileText, isActive: pathname === '/admin' && adminTab === 'AUDIT_LOGS' },
      ]
    : isOwner
    ? [
        { label: 'Dashboard', href: '/owner?tab=dashboard', icon: LayoutDashboard, isActive: pathname === '/owner' && (ownerTab === 'dashboard' || !ownerTab) },
        { label: 'Slots', href: '/owner?tab=slots', icon: CalendarDays, isActive: pathname === '/owner' && ownerTab === 'slots' },
        { label: 'Bookings', href: '/owner?tab=bookings', icon: ClipboardList, isActive: pathname === '/owner' && ownerTab === 'bookings' },
        { label: 'My Turf', href: '/owner?tab=turf', icon: Building2, isActive: pathname === '/owner' && ownerTab === 'turf' },
      ]
    : [
        { label: 'Home', href: '/', icon: Home, isActive: pathname === '/' },
        { label: 'Find Players', href: '/find-players', icon: Users, isActive: pathname.startsWith('/find-players') },
        { label: 'My Bookings', href: '/my-bookings', icon: CalendarDays, isActive: pathname.startsWith('/my-bookings') },
        { label: 'Teams', href: '/teams', icon: Shield, isActive: pathname.startsWith('/teams') },
      ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm">
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 relative">
        
        {/* Left: Back button OR App Brand */}
        {isDetailPage ? (
          <div className="flex items-center space-x-2.5 min-w-0">
            <button 
              onClick={() => router.back()}
              className="p-1.5 -ml-1 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              aria-label="Go back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Link href="/" className="w-8 h-8 rounded-lg bg-emerald-800 flex items-center justify-center text-white text-base shadow-sm flex-shrink-0">
              🏏
            </Link>
            <span className="text-base font-bold text-slate-900 tracking-tight truncate">
              {getHeaderTitle()}
            </span>
          </div>
        ) : isAdminPage || isAdmin ? (
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-600 to-rose-800 flex items-center justify-center text-white shadow-md shadow-rose-900/10 flex-shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-700">
                ADMIN WORKSPACE
              </span>
              <span className="text-sm font-extrabold text-slate-900 leading-tight truncate">
                Platform Command Center
              </span>
            </div>
          </div>
        ) : isOwnerPage || isOwner ? (
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-800 to-teal-900 flex items-center justify-center text-white shadow-md shadow-emerald-900/10 flex-shrink-0">
              <span className="text-base font-black">👑</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#065f46]">
                OWNER WORKSPACE
              </span>
              <span className="text-sm font-extrabold text-slate-900 leading-tight truncate">
                Turf Management Hub
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center space-x-2.5 min-w-0" ref={locationMenuRef}>
            <Link
              href="/"
              className="w-9 h-9 rounded-xl bg-[#065f46] flex items-center justify-center text-white shadow-md shadow-emerald-900/10 flex-shrink-0 hover:bg-[#047857] transition-colors"
              title="BoxKhel Home"
            >
              <span className="text-lg">🏏</span>
            </Link>
            <div className="flex flex-col min-w-0">
              <Link href="/" className="text-[10px] font-black uppercase tracking-wider text-slate-500 hover:text-emerald-700 transition-colors w-fit">
                BOXKHEL
              </Link>
              <button
                type="button"
                onClick={() => setShowLocationMenu((prev) => !prev)}
                className="flex items-center space-x-1 text-sm font-bold text-slate-900 hover:text-emerald-700 transition-colors cursor-pointer"
              >
                <span className="truncate max-w-[140px] sm:max-w-[200px]">{selectedArea}</span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-500 flex-shrink-0 transition-transform ${showLocationMenu ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {/* Location Dropdown Modal */}
            {showLocationMenu && (
              <div className="absolute left-4 sm:left-6 top-14 w-64 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50 animate-in fade-in slide-in-from-top-2">
                <div className="px-3.5 py-1.5 text-[11px] font-bold uppercase text-slate-400">Select Area</div>
                {['All Areas', ...localities.map((a) => {
                  const matchedGround = grounds.find((g) => g.area?.toLowerCase() === a.toLowerCase());
                  const cityLabel = matchedGround?.city?.trim() || 'Surat';
                  return `${a}, ${cityLabel}`;
                })].map((area) => (
                  <button
                    key={area}
                    type="button"
                    onClick={() => { setSelectedArea(area); setShowLocationMenu(false); }}
                    className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between hover:bg-emerald-50 cursor-pointer ${selectedArea === area ? 'text-emerald-700 font-bold bg-emerald-50/50' : 'text-slate-700'}`}
                  >
                    <span>{area}</span>
                    {selectedArea === area && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Center: Desktop / Tablet Top Navigation */}
        <nav className="hidden md:flex items-center space-x-1 bg-slate-100/80 p-1 rounded-2xl border border-slate-200/70">
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={(e) => {
                  if (!requestProtectedNavigation(item.href)) {
                    e.preventDefault();
                  }
                }}
                className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  item.isActive
                    ? 'bg-white text-[#065f46] shadow-sm ring-1 ring-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right Actions: Role Badge / Conditional Role Switch + Notification Bell + Profile Avatar */}
        <div className="flex items-center space-x-2 flex-shrink-0">
          {isAuthenticated && isAdmin && (
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
              🛡️ Admin
            </span>
          )}

          {isAuthenticated && !isAdmin && availableRoles.length > 1 && (
            <button
              type="button"
              disabled={switchingRole}
              onClick={async () => {
                const targetRole = isOwner ? 'PLAYER' : 'OWNER';
                const targetPath = targetRole === 'OWNER' ? '/owner' : '/';
                if (!requestProtectedNavigation(targetPath)) {
                  return;
                }
                setSwitchingRole(true);
                const ok = await switchRole(targetRole);
                setSwitchingRole(false);
                if (ok) {
                  router.push(targetPath);
                }
              }}
              className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-all border cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                isOwner
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  : 'bg-emerald-50 hover:bg-emerald-100 text-[#065f46] border-emerald-200'
              }`}
              title={isOwner ? 'Switch to Player Account' : 'Switch to Owner Account'}
            >
              {switchingRole ? 'Switching...' : isOwner ? '🏏 Switch to Player' : '👑 Switch to Owner'}
            </button>
          )}

          {/* Notification Bell */}
          <Link
            href={isAdmin ? '/admin' : isOwner ? '/owner?tab=bookings' : '/my-bookings'}
            onClick={(e) => {
              const target = isAdmin ? '/admin' : isOwner ? '/owner?tab=bookings' : '/my-bookings';
              if (!requestProtectedNavigation(target)) {
                e.preventDefault();
              }
            }}
            className="relative p-2 rounded-full hover:bg-slate-100 text-slate-700 transition-colors"
            title="Notifications"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#ff6813] ring-2 ring-white" />
            )}
          </Link>

          {/* User Profile Avatar / Login trigger */}
          {isAuthenticated ? (
            <Link
              href="/profile"
              onClick={(e) => {
                if (!requestProtectedNavigation('/profile')) {
                  e.preventDefault();
                }
              }}
              className="relative rounded-full ring-2 ring-emerald-600/40 hover:ring-emerald-600 transition-all overflow-hidden flex-shrink-0 flex items-center"
              title="My Profile"
            >
              {currentUser.photoUrl ? (
                <img
                  src={currentUser.photoUrl}
                  alt={currentUser.name}
                  className="w-8 h-8 rounded-full object-cover"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-emerald-50 text-[#065f46] flex items-center justify-center">
                  <UserIcon className="w-4 h-4" />
                </div>
              )}
            </Link>
          ) : (
            <Link
              href="/login"
              className="px-3 py-1.5 rounded-full stitch-btn-orange text-xs font-bold shadow-sm"
              title="Sign In"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};

export const Header: React.FC = () => {
  return (
    <Suspense fallback={<header className="h-14 bg-white border-b border-slate-100" />}>
      <HeaderContent />
    </Suspense>
  );
};
