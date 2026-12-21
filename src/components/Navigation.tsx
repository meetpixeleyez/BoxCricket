"use client";

import React, { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { 
  Home, 
  Users, 
  CalendarDays, 
  Shield, 
  User as UserIcon,
  Building2,
  LayoutDashboard,
  ClipboardList,
  Activity,
  FileText
} from 'lucide-react';
import { useApp } from '@/context/AppContext';

const NavigationContent: React.FC = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { currentUser, requestProtectedNavigation } = useApp();

  const isOwner = currentUser.role === 'OWNER';
  const isAdmin = currentUser.role === 'ADMIN';
  const ownerTab = searchParams.get('tab') || 'dashboard';
  const adminTab = searchParams.get('tab') || 'GROUNDS';

  const playerNavItems = [
    { label: 'Home', href: '/', icon: Home, isSelected: pathname === '/' },
    { label: 'Players', href: '/find-players', icon: Users, isSelected: pathname.startsWith('/find-players') },
    { label: 'Bookings', href: '/my-bookings', icon: CalendarDays, isSelected: pathname.startsWith('/my-bookings') },
    { label: 'Teams', href: '/teams', icon: Shield, isSelected: pathname.startsWith('/teams') },
    { label: 'Profile', href: '/profile', icon: UserIcon, isSelected: pathname.startsWith('/profile') },
  ];

  const ownerNavItems = [
    { 
      label: 'Dashboard', 
      href: '/owner?tab=dashboard', 
      icon: LayoutDashboard, 
      isSelected: pathname === '/owner' && (ownerTab === 'dashboard' || !ownerTab) 
    },
    { 
      label: 'Slots', 
      href: '/owner?tab=slots', 
      icon: CalendarDays, 
      isSelected: pathname === '/owner' && ownerTab === 'slots' 
    },
    { 
      label: 'Bookings', 
      href: '/owner?tab=bookings', 
      icon: ClipboardList, 
      isSelected: pathname === '/owner' && ownerTab === 'bookings' 
    },
    { 
      label: 'My Turf', 
      href: '/owner?tab=turf', 
      icon: Building2, 
      isSelected: pathname === '/owner' && ownerTab === 'turf' 
    },
    { 
      label: 'Profile', 
      href: '/profile', 
      icon: UserIcon, 
      isSelected: pathname.startsWith('/profile') 
    },
  ];

  const adminNavItems = [
    {
      label: 'Grounds',
      href: '/admin?tab=GROUNDS',
      icon: Building2,
      isSelected: pathname === '/admin' && (adminTab === 'GROUNDS' || !adminTab),
    },
    {
      label: 'Metrics',
      href: '/admin?tab=METRICS',
      icon: Activity,
      isSelected: pathname === '/admin' && adminTab === 'METRICS',
    },
    {
      label: 'Audit Logs',
      href: '/admin?tab=AUDIT_LOGS',
      icon: FileText,
      isSelected: pathname === '/admin' && adminTab === 'AUDIT_LOGS',
    },
    {
      label: 'Profile',
      href: '/profile',
      icon: UserIcon,
      isSelected: pathname.startsWith('/profile'),
    },
  ];

  const items = isAdmin ? adminNavItems : isOwner ? ownerNavItems : playerNavItems;

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 w-full z-50 bg-white/95 backdrop-blur-lg border-t border-slate-200 px-2 py-2 flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.05)] safe-area-bottom">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = item.isSelected;

        return (
          <Link
            key={item.label}
            href={item.href}
            onClick={(e) => {
              if (!requestProtectedNavigation(item.href)) {
                e.preventDefault();
              }
            }}
            className={`flex flex-col items-center justify-center py-0.5 px-2.5 rounded-xl transition-all ${
              isActive
                ? 'text-[#065f46] font-extrabold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className={`w-5 h-5 transition-transform ${isActive ? 'scale-110 stroke-[2.5]' : 'stroke-[1.75]'}`} />
            <span className={`text-[11px] mt-0.5 tracking-tight ${isActive ? 'font-black text-[#065f46]' : 'font-medium text-slate-500'}`}>
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
};

export const Navigation: React.FC = () => {
  return (
    <Suspense fallback={null}>
      <NavigationContent />
    </Suspense>
  );
};
