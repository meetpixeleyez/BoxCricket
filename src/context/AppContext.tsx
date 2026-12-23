"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

// Deduplicates /api/auth/me across React StrictMode double-mounts
let sessionFetchPromise: Promise<any> | null = null;
function fetchSessionOnce() {
  if (!sessionFetchPromise) {
    sessionFetchPromise = fetch('/api/auth/me')
      .then((res) => res.json())
      .finally(() => {
        setTimeout(() => {
          sessionFetchPromise = null;
        }, 1000);
      });
  }
  return sessionFetchPromise;
}

let groundsFetchPromise: Promise<any> | null = null;
function fetchGroundsOnce() {
  if (!groundsFetchPromise) {
    groundsFetchPromise = fetch('/api/grounds')
      .then((res) => res.json())
      .finally(() => {
        setTimeout(() => {
          groundsFetchPromise = null;
        }, 1000);
      });
  }
  return groundsFetchPromise;
}

let bookingsFetchPromise: Promise<any> | null = null;
function fetchBookingsOnce() {
  if (!bookingsFetchPromise) {
    bookingsFetchPromise = fetch('/api/bookings')
      .then((res) => res.json())
      .finally(() => {
        setTimeout(() => {
          bookingsFetchPromise = null;
        }, 1000);
      });
  }
  return bookingsFetchPromise;
}
import {
  User,
  UserRole,
  Ground,
  Booking,
  AvailabilityPost,
  TeamPost,
  JoinRequest,
  Team,
  Challenge,
  Review,
  NotificationItem,
  AuditLog,
  PlatformFeeLedger,
  RefundTier
} from '@/types';
import { normalizeAmenity, SURAT_AREAS } from '@/lib/constants';
import { translations, Language } from '@/lib/translations';
import { getBookingStartTime, getBookingEndTime, formatBookingTimeRanges } from '@/lib/dateUtils';

const EMPTY_GUEST_USER: User = {
  id: '',
  phone: '',
  name: '',
  role: 'PLAYER',
  city: '',
  homeArea: '',
  createdAt: '',
};

interface OfflineBlock {
  id: string;
  boxId: string;
  groundId: string;
  date: string;
  startTime: string;
  endTime: string;
  reason: string;
}

interface AppContextType {
  currentUser: User;
  setCurrentUser: (user: User) => void;
  availableRoles: UserRole[];
  setAvailableRoles: (roles: UserRole[]) => void;
  switchRole: (role: UserRole) => Promise<boolean>;
  isAuthenticated: boolean;
  setIsAuthenticated: (auth: boolean) => void;
  isInitializing: boolean;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  logout: () => Promise<void>;
  language: Language;
  setLanguage: (lang: Language) => void;
  t: typeof translations['en'];
  
  // Global Localities Catalog
  localities: string[];
  addLocality: (newLocality: string) => { name: string; alreadyExisted: boolean };

  // Grounds
  grounds: Ground[];
  addGround: (
    ground: Omit<Ground, 'id' | 'createdAt' | 'avgRating' | 'totalReviews'>
  ) => Promise<{ success: boolean; ground?: Ground; message?: string }>;
  updateGround: (
    id: string,
    updates: Partial<Ground>
  ) => Promise<{ success: boolean; ground?: Ground; message?: string }>;
  
  // Bookings
  bookings: Booking[];
  createBooking: (bookingData: {
    id?: string;
    boxId: string;
    boxName: string;
    groundId: string;
    groundName: string;
    groundArea: string;
    groundPhone: string;
    groundAddress: string;
    date: string;
    startTime?: string;
    endTime?: string;
    slots?: Array<{ startTime: string; endTime: string }>;
    totalAmount: number;
    advanceAmount: number;
    balanceAmount: number;
    paymentStatus: 'UNPAID' | 'ADVANCE_PAID' | 'FULLY_PAID';
    utr?: string;
    refundPolicySnapshot: RefundTier[];
  }) => Booking;
  createOfflineBooking: (bookingData: {
    boxId: string;
    boxName: string;
    groundId: string;
    groundName: string;
    groundArea: string;
    groundPhone: string;
    groundAddress: string;
    date: string;
    startTime: string;
    endTime: string;
    segments?: Array<{ startTime: string; endTime: string }>;
    totalAmount: number;
    advanceAmount: number;
    balanceAmount: number;
    playerName: string;
    playerPhone: string;
    paymentMode?: 'CASH' | 'UPI';
    notes?: string;
  }) => Promise<{ success: boolean; booking?: Booking; message?: string }>;
  markBalancePaid: (bookingId: string, paymentMode?: 'CASH' | 'UPI') => void;
  cancelBooking: (bookingId: string, reason: string, options?: { isOwnerAction?: boolean }) => { refundAmount: number; refundPercent: number };
  verifyAdvancePayment: (bookingId: string, received: boolean) => void;
  markBookingCompleted: (bookingId: string, options?: { collectBalance?: boolean; paymentMode?: 'CASH' | 'UPI' }) => void;
  markBookingRefunded: (bookingId: string) => void;
  refreshBookings: () => Promise<void>;
  
  // Offline Blocks & Locks
  offlineBlocks: OfflineBlock[];
  addOfflineBlock: (block: Omit<OfflineBlock, 'id'>) => void;
  removeOfflineBlock: (id: string) => void;
  lockSlotForMaintenance: (lockData: {
    boxId: string;
    groundId: string;
    date: string;
    startTime: string;
    endTime: string;
    segments?: Array<{ startTime: string; endTime: string }>;
    reason: string;
  }) => Promise<{ success: boolean; message?: string }>;
  unlockSlot: (identifier: string) => void;

  availabilityPosts: AvailabilityPost[];
  createAvailabilityPost: (post: Omit<AvailabilityPost, 'id' | 'playerId' | 'playerName' | 'createdAt' | 'status'> & { playerPhone?: string }) => AvailabilityPost;
  updateAvailabilityPost: (id: string, updates: Partial<AvailabilityPost>) => void;
  updateAvailabilityPostStatus: (id: string, status: 'ACTIVE' | 'EXPIRED' | 'MATCHED') => void;
  deleteAvailabilityPost: (id: string) => void;
  teamPosts: TeamPost[];
  createTeamPost: (post: Omit<TeamPost, 'id' | 'captainId' | 'captainName' | 'createdAt' | 'status'> & { captainPhone?: string }) => TeamPost;
  updateTeamPost: (id: string, updates: Partial<TeamPost>) => void;
  updateTeamPostStatus: (id: string, status: 'OPEN' | 'FILLED' | 'CLOSED') => void;
  deleteTeamPost: (id: string) => void;
  joinRequests: JoinRequest[];
  sendJoinRequest: (req: Omit<JoinRequest, 'id' | 'senderId' | 'senderName' | 'senderPhone' | 'senderRole' | 'senderSkill' | 'createdAt' | 'status'>) => JoinRequest;
  respondJoinRequest: (requestId: string, status: 'ACCEPTED' | 'REJECTED', rejectMessage?: string) => void;
  deleteJoinRequest: (requestId: string) => void;
  clearResolvedIncomingRequests: (userId: string) => void;

  // Teams & Challenges
  teams: Team[];
  createTeam: (team: Omit<Team, 'id' | 'captainId' | 'captainName' | 'captainPhone' | 'matchesPlayed' | 'matchesWon' | 'createdAt'>) => Team;
  challenges: Challenge[];
  createChallenge: (chal: Omit<Challenge, 'id' | 'fromCaptainName' | 'fromCaptainPhone' | 'status' | 'createdAt'>) => Challenge;
  respondChallenge: (challengeId: string, status: 'ACCEPTED' | 'DECLINED' | 'COUNTERED', counterDate?: string, counterTime?: string) => void;
  submitMatchScore: (challengeId: string, winnerTeamId: string, scoreA: string, scoreB: string) => void;

  // Reviews
  reviews: Review[];
  addReview: (review: Omit<Review, 'id' | 'playerId' | 'playerName' | 'createdAt'>) => void;
  replyToReview: (reviewId: string, reply: string) => void;

  // Platform Ledger & Admin
  ledger: PlatformFeeLedger[];
  auditLogs: AuditLog[];
  addAuditLog: (action: string, entityType: AuditLog['entityType'], entityId: string, details: string) => void;
  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  unreadCount: number;

  // Unsaved Owner Wizard Navigation Guard
  hasUnsavedOwnerDraft: boolean;
  setHasUnsavedOwnerDraft: (val: boolean) => void;
  pendingNavHref: string | null;
  requestProtectedNavigation: (href: string) => boolean;
  clearPendingNavHref: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const savedAuth = localStorage.getItem('boxkhel_auth');
      if (savedAuth !== null) {
        return savedAuth === 'true';
      }
    }
    return false; // Default strictly to unauthenticated
  });

  const [currentUser, setCurrentUser] = useState<User>(() => {
    if (typeof window !== 'undefined') {
      const savedUser = localStorage.getItem('boxkhel_user');
      if (savedUser) {
        try {
          return JSON.parse(savedUser);
        } catch (e) {}
      }
    }
    return EMPTY_GUEST_USER;
  });

  const [availableRoles, setAvailableRolesState] = useState<UserRole[]>(() => {
    if (typeof window !== 'undefined') {
      const savedRoles = localStorage.getItem('boxkhel_roles');
      if (savedRoles) {
        try {
          const parsed = JSON.parse(savedRoles);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return ['PLAYER'];
  });

  const setAvailableRoles = (roles: UserRole[]) => {
    setAvailableRolesState(roles);
    if (typeof window !== 'undefined') {
      localStorage.setItem('boxkhel_roles', JSON.stringify(roles));
    }
  };

  const updateCurrentUser = (user: User) => {
    setCurrentUser(user);
    setIsAuthenticated(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('boxkhel_user', JSON.stringify(user));
      localStorage.setItem('boxkhel_auth', 'true');
    }
  };

  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [language, setLanguage] = useState<Language>('en');

  // Check active session from PostgreSQL on mount
  useEffect(() => {
    async function checkSession() {
      try {
        const data = await fetchSessionOnce();
        if (data.success && data.authenticated && data.user) {
          setIsAuthenticated(true);
          const profile = data.user.playerProfile;
          const userObj: User = {
            id: data.user.id,
            phone: data.user.phone,
            name: data.user.name,
            role: data.user.role as UserRole,
            city: data.user.city || 'Surat',
            photoUrl: data.user.photoUrl || undefined,
            isBlocked: false,
            playingRole: profile?.playingRole || 'ALL_ROUNDER',
            skillLevel: profile?.skillLevel || 'INTERMEDIATE',
            homeArea: profile?.homeArea || '',
            createdAt: new Date().toISOString(),
          };
          setCurrentUser(userObj);
          const rolesFromServer: UserRole[] =
            Array.isArray(data.availableRoles) && data.availableRoles.length > 0
              ? data.availableRoles
              : [userObj.role];
          setAvailableRoles(rolesFromServer);
          if (typeof window !== 'undefined') {
            localStorage.setItem('boxkhel_user', JSON.stringify(userObj));
            localStorage.setItem('boxkhel_auth', 'true');
          }
        } else {
          // Server session is invalid/unauthenticated: clear any stale client auth
          setIsAuthenticated(false);
          setCurrentUser(EMPTY_GUEST_USER);
          setAvailableRoles(['PLAYER']);
          if (typeof window !== 'undefined') {
            localStorage.setItem('boxkhel_auth', 'false');
            localStorage.removeItem('boxkhel_user');
            localStorage.removeItem('boxkhel_roles');
          }
        }
      } catch (err) {
        console.error('Session check failed:', err);
      } finally {
        setIsInitializing(false);
      }
    }
    checkSession();
    fetchGroundsOnce()
      .then((data) => {
        if (data?.success && Array.isArray(data.grounds)) {
          setGrounds(data.grounds);
        }
      })
      .catch(() => {});
    fetchBookingsOnce()
      .then((data) => {
        if (data?.success && Array.isArray(data.bookings)) {
          setBookings(data.bookings);
        }
      })
      .catch(() => {});

    // Hydrate all remaining domain data directly from PostgreSQL (zero localStorage mocks)
    fetch('/api/blocks')
      .then((r) => r.json())
      .then((d) => { if (d?.success && Array.isArray(d.blocks)) setOfflineBlocks(d.blocks); })
      .catch(() => {});
    fetch('/api/availability-posts')
      .then((r) => r.json())
      .then((d) => { if (d?.success && Array.isArray(d.posts)) setAvailabilityPosts(d.posts); })
      .catch(() => {});
    fetch('/api/team-posts')
      .then((r) => r.json())
      .then((d) => { if (d?.success && Array.isArray(d.posts)) setTeamPosts(d.posts); })
      .catch(() => {});
    fetch('/api/join-requests')
      .then((r) => r.json())
      .then((d) => { if (d?.success && Array.isArray(d.requests)) setJoinRequests(d.requests); })
      .catch(() => {});
    fetch('/api/teams')
      .then((r) => r.json())
      .then((d) => { if (d?.success && Array.isArray(d.teams)) setTeams(d.teams); })
      .catch(() => {});
    fetch('/api/challenges')
      .then((r) => r.json())
      .then((d) => { if (d?.success && Array.isArray(d.challenges)) setChallenges(d.challenges); })
      .catch(() => {});
    fetch('/api/reviews')
      .then((r) => r.json())
      .then((d) => { if (d?.success && Array.isArray(d.reviews)) setReviews(d.reviews); })
      .catch(() => {});
  }, []);

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {}
    setIsAuthenticated(false);
    setCurrentUser(EMPTY_GUEST_USER);
    setAvailableRoles(['PLAYER']);
    if (typeof window !== 'undefined') {
      localStorage.setItem('boxkhel_auth', 'false');
      localStorage.removeItem('boxkhel_user');
      localStorage.removeItem('boxkhel_roles');
    }
  };

  // Dynamic Localities Catalog (Surat base areas + live ground areas)
  const [extraLocalities, setExtraLocalities] = useState<string[]>([]);
  const [grounds, setGrounds] = useState<Ground[]>([]);

  const localities = React.useMemo(() => {
    const base = SURAT_AREAS.filter((a) => a !== 'All Areas');
    const fromGrounds = grounds.map((g) => g.area).filter(Boolean);
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const loc of [...base, ...fromGrounds, ...extraLocalities]) {
      const key = loc.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        combined.push(loc.trim());
      }
    }
    return combined;
  }, [grounds, extraLocalities]);

  const addLocality = (rawName: string): { name: string; alreadyExisted: boolean } => {
    const trimmed = rawName.trim();
    if (!trimmed) return { name: '', alreadyExisted: false };

    const formatted = trimmed
      .split(/\s+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');

    const existing = localities.find(loc => loc.toLowerCase() === formatted.toLowerCase());
    if (existing) {
      return { name: existing, alreadyExisted: true };
    }

    setExtraLocalities((prev) => [...prev, formatted]);
    return { name: formatted, alreadyExisted: false };
  };

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [offlineBlocks, setOfflineBlocks] = useState<OfflineBlock[]>([]);
  const [availabilityPosts, setAvailabilityPosts] = useState<AvailabilityPost[]>([]);
  const [teamPosts, setTeamPosts] = useState<TeamPost[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [ledger, setLedger] = useState<PlatformFeeLedger[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [hasUnsavedOwnerDraft, setHasUnsavedOwnerDraft] = useState<boolean>(false);
  const [pendingNavHref, setPendingNavHref] = useState<string | null>(null);

  const requestProtectedNavigation = (href: string): boolean => {
    if (hasUnsavedOwnerDraft) {
      setPendingNavHref(href);
      return false;
    }
    return true;
  };

  const clearPendingNavHref = () => setPendingNavHref(null);

  // Derive platform fee ledger dynamically from completed bookings
  useEffect(() => {
    const computedLedger: PlatformFeeLedger[] = bookings
      .filter((b) => b.status === 'COMPLETED')
      .map((b) => {
        const ground = grounds.find((g) => g.id === b.groundId);
        return {
          id: `led_${b.id}`,
          ownerId: ground?.ownerId || '',
          ownerName: ground?.ownerName || '',
          bookingId: b.id,
          groundName: b.groundName,
          bookingAmount: b.totalAmount,
          feePercent: 5,
          feeAmount: Math.round((b.totalAmount * 5) / 100),
          status: 'ACCRUED',
          periodMonth: b.date.slice(0, 7),
          createdAt: b.createdAt,
        };
      });
    setLedger(computedLedger);
  }, [bookings, grounds]);

  const autoCompletedIdsRef = React.useRef<Set<string>>(new Set());

  // Auto-complete bookings and sync past slots automatically when end time passes (IST)
  useEffect(() => {
    const autoSyncSlotLifecycles = () => {
      const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      const todayStr = `${y}-${m}-${d}`;
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      const toPersistIds: string[] = [];

      setBookings(prev => {
        let hasChanges = false;
        const updated = prev.map(b => {
          if (b.status === 'CONFIRMED' && (b.balanceAmount || 0) <= 0) {
            const startTimeStr = getBookingStartTime(b);
            const endTimeStr = getBookingEndTime(b);
            if (!endTimeStr) return b;
            const [sh, sm] = (startTimeStr || '00:00').split(':').map(Number);
            const [eh, em] = endTimeStr.split(':').map(Number);
            const startMinutes = (sh || 0) * 60 + (sm || 0);
            let endMinutes = (eh || 0) * 60 + (em || 0);
            if (endMinutes <= startMinutes) {
              endMinutes += 24 * 60;
            }

            const isFinished = b.date < todayStr || (b.date === todayStr && endMinutes <= currentMinutes);
            if (isFinished) {
              hasChanges = true;
              const canPersist =
                isAuthenticated &&
                (currentUser.role === 'ADMIN' ||
                  grounds.some(g => g.id === b.groundId && g.ownerId === currentUser.id));
              if (canPersist && !autoCompletedIdsRef.current.has(b.id)) {
                autoCompletedIdsRef.current.add(b.id);
                toPersistIds.push(b.id);
              }
              return { ...b, status: 'COMPLETED' as const };
            }
          }
          return b;
        });
        return hasChanges ? updated : prev;
      });

      toPersistIds.forEach((id) => {
        fetch(`/api/bookings/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'MARK_COMPLETED' }),
        }).catch(() => {
          autoCompletedIdsRef.current.delete(id);
        });
      });
    };

    autoSyncSlotLifecycles();
    const interval = setInterval(autoSyncSlotLifecycles, 30000); // sync every 30s
    return () => clearInterval(interval);
  }, [isAuthenticated, currentUser.role, currentUser.id, grounds]);

  const switchRole = async (role: UserRole): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/switch-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetRole: role }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.user) {
        return false;
      }
      const profile = data.user.playerProfile;
      const userObj: User = {
        id: data.user.id,
        phone: data.user.phone,
        name: data.user.name,
        role: data.user.role as UserRole,
        city: data.user.city || 'Surat',
        photoUrl: data.user.photoUrl || undefined,
        isBlocked: false,
        playingRole: profile?.playingRole || 'ALL_ROUNDER',
        skillLevel: profile?.skillLevel || 'INTERMEDIATE',
        homeArea: profile?.homeArea || '',
        createdAt: new Date().toISOString(),
      };
      updateCurrentUser(userObj);
      if (Array.isArray(data.availableRoles)) {
        setAvailableRoles(data.availableRoles);
      }
      return true;
    } catch (err) {
      console.error('Failed to switch role:', err);
      return false;
    }
  };

  const addAuditLog = (action: string, entityType: AuditLog['entityType'], entityId: string, details: string) => {
    const newLog: AuditLog = {
      id: `audit_${Date.now()}`,
      adminId: currentUser.id || '',
      adminName: currentUser.name || 'System',
      action,
      entityType,
      entityId,
      details,
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [newLog, ...prev]);
  };

  // Ground Operations
  const addGround = async (
    groundData: Omit<Ground, 'id' | 'createdAt' | 'avgRating' | 'totalReviews'>
  ): Promise<{ success: boolean; ground?: Ground; message?: string }> => {
    try {
      const res = await fetch('/api/grounds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(groundData),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success || !data.ground) {
        return {
          success: false,
          message: data?.message || 'Failed to register ground. Please try again.',
        };
      }

      setGrounds((prev) => {
        const syncedPayment = data.ground.paymentSettings;
        const ownerId = data.ground.ownerId;
        const updatedPrev = syncedPayment
          ? prev.map((g) => (g.ownerId === ownerId ? { ...g, paymentSettings: syncedPayment } : g))
          : prev;
        return [data.ground, ...updatedPrev];
      });
      addAuditLog(
        'GROUND_CREATED',
        'GROUND',
        data.ground.id,
        `Ground "${data.ground.name}" registered in ${data.ground.area}`
      );
      return { success: true, ground: data.ground };
    } catch (err) {
      console.error('Failed to persist new ground:', err);
      return {
        success: false,
        message: 'Network error while saving ground. Please check your connection and try again.',
      };
    }
  };

  const updateGround = async (
    id: string,
    updates: Partial<Ground>
  ): Promise<{ success: boolean; ground?: Ground; message?: string }> => {
    const sanitizedUpdates = { ...updates };
    if (sanitizedUpdates.amenities) {
      sanitizedUpdates.amenities = Array.from(
        new Set(sanitizedUpdates.amenities.map(normalizeAmenity).filter(Boolean))
      );
    }

    try {
      const res = await fetch(`/api/grounds/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizedUpdates),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success || !data.ground) {
        return {
          success: false,
          message: data?.message || 'Failed to update ground. Please try again.',
        };
      }

      setGrounds((prev) => {
        const syncedPayment = data.ground.paymentSettings;
        const ownerId = data.ground.ownerId;
        return prev.map((g) => {
          if (g.id === id) return data.ground;
          if (syncedPayment && g.ownerId === ownerId) {
            return { ...g, paymentSettings: syncedPayment };
          }
          return g;
        });
      });
      addAuditLog('GROUND_UPDATED', 'GROUND', id, `Ground settings updated`);
      return { success: true, ground: data.ground };
    } catch (err) {
      console.error('Failed to persist ground update:', err);
      return {
        success: false,
        message: 'Network error while updating ground. Please check your connection and try again.',
      };
    }
  };

  const refreshBookings = async () => {
    try {
      const [bRes, blRes] = await Promise.all([
        fetch('/api/bookings', { cache: 'no-store' }),
        fetch('/api/blocks', { cache: 'no-store' }),
      ]);
      const [bData, blData] = await Promise.all([bRes.json(), blRes.json()]);
      if (bData?.success && Array.isArray(bData.bookings)) {
        setBookings(bData.bookings);
      }
      if (blData?.success && Array.isArray(blData.blocks)) {
        setOfflineBlocks(blData.blocks);
      }
    } catch {}
  };

  // Auto-refresh bookings every 20s for owners so new online bookings & holds stay in sync
  useEffect(() => {
    if (!isAuthenticated || currentUser.role !== 'OWNER') return;
    const interval = setInterval(() => {
      refreshBookings();
    }, 20000);
    return () => clearInterval(interval);
  }, [isAuthenticated, currentUser.role]);

  // Booking Operations
  const createBooking = (bookingData: {
    id?: string;
    boxId: string;
    boxName: string;
    groundId: string;
    groundName: string;
    groundArea: string;
    groundPhone: string;
    groundAddress: string;
    date: string;
    startTime?: string;
    endTime?: string;
    slots?: Array<{ startTime: string; endTime: string }>;
    totalAmount: number;
    advanceAmount: number;
    balanceAmount: number;
    paymentStatus: 'UNPAID' | 'ADVANCE_PAID' | 'FULLY_PAID';
    utr?: string;
    refundPolicySnapshot: RefundTier[];
  }): Booking => {
    const id = bookingData.id || `BK-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const resolvedSlots =
      Array.isArray(bookingData.slots) && bookingData.slots.length > 0
        ? bookingData.slots
        : bookingData.startTime && bookingData.endTime
        ? [{ startTime: bookingData.startTime, endTime: bookingData.endTime }]
        : [];
    const newBooking: Booking = {
      id,
      boxId: bookingData.boxId,
      boxName: bookingData.boxName,
      groundId: bookingData.groundId,
      groundName: bookingData.groundName,
      groundArea: bookingData.groundArea,
      groundPhone: bookingData.groundPhone,
      groundAddress: bookingData.groundAddress,
      date: bookingData.date,
      slots: resolvedSlots,
      totalAmount: bookingData.totalAmount,
      advanceAmount: bookingData.advanceAmount,
      balanceAmount: bookingData.balanceAmount,
      paymentStatus: bookingData.paymentStatus,
      utr: bookingData.utr,
      refundPolicySnapshot: bookingData.refundPolicySnapshot,
      playerId: currentUser.id,
      playerName: currentUser.name,
      playerPhone: currentUser.phone,
      status: 'CONFIRMED',
      advanceVerified: false,
      createdAt: new Date().toISOString()
    };

    setBookings(prev => [newBooking, ...prev.filter((b) => b.id !== id)]);

    const ground = grounds.find(g => g.id === bookingData.groundId);
    if (ground) {
      const ownerNotif: NotificationItem = {
        id: `notif_${Date.now()}_owner`,
        userId: ground.ownerId,
        title: `New Confirmed Booking: ${bookingData.boxName}`,
        message: `${currentUser.name} (${currentUser.phone}) booked slot ${bookingData.date} ${formatBookingTimeRanges(newBooking)}. Total: ₹${bookingData.totalAmount}`,
        type: 'BOOKING',
        read: false,
        createdAt: new Date().toISOString()
      };
      setNotifications(prev => [ownerNotif, ...prev]);
    }

    return newBooking;
  };

  const syncBookingPatch = (bookingId: string, body: Record<string, unknown>) => {
    fetch(`/api/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((res) => {
        if (!res.ok) refreshBookings();
      })
      .catch((err) => {
        console.error('Failed to persist booking update:', err);
        refreshBookings();
      });
  };

  const removeWalkInBlocksForBooking = (booking: Booking) => {
    if (booking.bookingSource !== 'OFFLINE') return;
    const segs = Array.isArray(booking.slots) ? booking.slots : [];
    setOfflineBlocks(prev =>
      prev.filter(ob => {
        const matchesSlot = segs.some(s => s.startTime === ob.startTime && s.endTime === ob.endTime);
        return !(
          ob.boxId === booking.boxId &&
          ob.date === booking.date &&
          matchesSlot &&
          (ob.reason || '').startsWith('Offline Walk-in:')
        );
      })
    );
  };

  const cancelBooking = (
    bookingId: string,
    reason: string,
    options?: { isOwnerAction?: boolean }
  ): { refundAmount: number; refundPercent: number } => {
    const booking = bookings.find(b => b.id === bookingId);
    if (!booking) return { refundAmount: 0, refundPercent: 0 };

    const normalizedReason = (reason || '').trim();
    const isNoShow = Boolean(options?.isOwnerAction) && normalizedReason.toLowerCase().includes('did not show up');

    if (isNoShow) {
      setBookings(prev => prev.map(b => (
        b.id === bookingId
          ? { ...b, status: 'NO_SHOW', cancellationReason: normalizedReason, refundAmount: 0 }
          : b
      )));
      removeWalkInBlocksForBooking(booking);
      syncBookingPatch(bookingId, { action: 'MARK_NO_SHOW', reason: normalizedReason });
      addAuditLog('BOOKING_NO_SHOW', 'BOOKING', bookingId, 'Marked as No Show by owner.');
      return { refundAmount: 0, refundPercent: 0 };
    }

    const isOwnerFaultCancel =
      Boolean(options?.isOwnerAction) &&
      (normalizedReason.toLowerCase().includes('maintenance') ||
        normalizedReason.toLowerCase().includes('weather') ||
        normalizedReason.toLowerCase().includes('double booking'));

    let refundPercent = 0;
    if (isOwnerFaultCancel) {
      refundPercent = 100;
    } else {
      const startTimeStr = getBookingStartTime(booking) || '00:00';
      const matchDateTime = new Date(`${booking.date}T${startTimeStr}:00`);
      const now = new Date();
      const diffHours = (matchDateTime.getTime() - now.getTime()) / (1000 * 60 * 60);

      const sortedTiers = [...(booking.refundPolicySnapshot || [])].sort((a, b) => b.hoursBefore - a.hoursBefore);
      for (const tier of sortedTiers) {
        if (diffHours >= tier.hoursBefore) {
          refundPercent = tier.refundPercent;
          break;
        }
      }
    }

    const refundAmount = Math.round((booking.advanceAmount * refundPercent) / 100);

    setBookings(prev => prev.map(b => {
      if (b.id === bookingId) {
        return {
          ...b,
          status: 'CANCELLED',
          paymentStatus: refundAmount > 0 ? 'REFUND_DUE' : b.paymentStatus,
          cancellationReason: normalizedReason,
          refundAmount: refundAmount
        };
      }
      return b;
    }));

    removeWalkInBlocksForBooking(booking);
    syncBookingPatch(bookingId, { action: 'CANCEL', reason: normalizedReason, fullRefund: isOwnerFaultCancel });

    addAuditLog('BOOKING_CANCELLED', 'BOOKING', bookingId, `Cancelled. Refund calculated: ₹${refundAmount} (${refundPercent}%)`);
    return { refundAmount, refundPercent };
  };

  const verifyAdvancePayment = (bookingId: string, received: boolean) => {
    setBookings(prev => prev.map(b => {
      if (b.id === bookingId) {
        if (received) {
          return {
            ...b,
            advanceVerified: true,
            paymentStatus: b.balanceAmount <= 0 ? 'FULLY_PAID' : 'ADVANCE_PAID',
          };
        } else {
          return {
            ...b,
            status: 'CANCELLED',
            advanceVerified: false,
            refundAmount: 0,
            cancellationReason: 'Owner flagged advance payment as NOT received in bank',
          };
        }
      }
      return b;
    }));

    syncBookingPatch(bookingId, { action: 'VERIFY_ADVANCE', received });
  };

  const markBookingCompleted = (
    bookingId: string,
    options?: { collectBalance?: boolean; paymentMode?: 'CASH' | 'UPI' }
  ) => {
    const booking = bookings.find(b => b.id === bookingId);
    if (!booking) return;
    if (booking.balanceAmount > 0 && !options?.collectBalance) return;

    setBookings(prev => prev.map(b =>
      b.id === bookingId
        ? {
            ...b,
            status: 'COMPLETED',
            paymentStatus: 'FULLY_PAID',
            balanceAmount: 0,
            advanceVerified: b.advanceAmount > 0 ? true : b.advanceVerified,
            ...(b.balanceAmount > 0 && options?.paymentMode ? { paymentMode: options.paymentMode } : {}),
          }
        : b
    ));

    syncBookingPatch(bookingId, {
      action: 'MARK_COMPLETED',
      collectBalance: Boolean(options?.collectBalance),
      paymentMode: options?.paymentMode,
    });
  };

  const markBookingRefunded = (bookingId: string) => {
    setBookings(prev => prev.map(b =>
      b.id === bookingId && b.paymentStatus === 'REFUND_DUE'
        ? { ...b, paymentStatus: 'REFUNDED' }
        : b
    ));

    syncBookingPatch(bookingId, { action: 'MARK_REFUNDED' });
  };

  // Offline Bookings & Balance Collection
  const createOfflineBooking = async (bookingData: {
    boxId: string;
    boxName: string;
    groundId: string;
    groundName: string;
    groundArea: string;
    groundPhone: string;
    groundAddress: string;
    date: string;
    startTime: string;
    endTime: string;
    segments?: Array<{ startTime: string; endTime: string }>;
    totalAmount: number;
    advanceAmount: number;
    balanceAmount: number;
    playerName: string;
    playerPhone: string;
    paymentMode?: 'CASH' | 'UPI';
    notes?: string;
  }): Promise<{ success: boolean; booking?: Booking; message?: string }> => {
    try {
      const res = await fetch('/api/bookings/offline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingData),
      });
      const d = await res.json();
      if (!res.ok || !d?.success) {
        refreshBookings();
        return { success: false, message: d?.message || 'Could not create offline booking.' };
      }

      const sb = d.booking;
      const savedId = sb?.id || `BK-OFF-${Date.now().toString().slice(-6)}`;
      const resolvedSlots =
        Array.isArray(sb?.slots) && sb.slots.length > 0
          ? sb.slots
          : Array.isArray(bookingData.segments) && bookingData.segments.length > 0
          ? bookingData.segments
          : [{ startTime: bookingData.startTime, endTime: bookingData.endTime }];
      const newBooking: Booking = {
        id: savedId,
        boxId: sb?.boxId || bookingData.boxId,
        boxName: bookingData.boxName,
        groundId: sb?.groundId || bookingData.groundId,
        groundName: bookingData.groundName,
        groundArea: bookingData.groundArea,
        groundPhone: bookingData.groundPhone,
        groundAddress: bookingData.groundAddress,
        playerId: sb?.playerId || currentUser.id,
        playerName: sb?.offlinePlayerName || bookingData.playerName,
        playerPhone: sb?.offlinePlayerPhone || bookingData.playerPhone,
        date: sb?.date || bookingData.date,
        slots: resolvedSlots,
        totalAmount: sb?.totalAmount ?? bookingData.totalAmount,
        advanceAmount: sb?.advanceAmount ?? bookingData.advanceAmount,
        balanceAmount: sb?.balanceAmount ?? bookingData.balanceAmount,
        paymentStatus: sb?.paymentStatus || (bookingData.balanceAmount <= 0 ? 'FULLY_PAID' : (bookingData.advanceAmount > 0 ? 'ADVANCE_PAID' : 'UNPAID')),
        status: sb?.status || 'CONFIRMED',
        refundPolicySnapshot: Array.isArray(sb?.refundPolicySnapshot) ? sb.refundPolicySnapshot : [],
        utr: sb?.utr ?? (bookingData.advanceAmount > 0 ? (bookingData.paymentMode === 'UPI' ? 'UPI-OFFLINE-COLLECT' : 'CASH-AT-TURF') : undefined),
        advanceVerified: sb?.advanceVerified ?? true,
        bookingSource: sb?.bookingSource || 'OFFLINE',
        paymentMode: sb?.paymentMode ?? (bookingData.advanceAmount > 0 ? (bookingData.paymentMode || 'CASH') : undefined),
        notes: sb?.notes ?? bookingData.notes,
        createdAt: sb?.createdAt || new Date().toISOString()
      };

      setBookings(prev => [newBooking, ...prev.filter((b) => b.id !== savedId)]);
      const addedBlocks: OfflineBlock[] =
        Array.isArray(d.blocks) && d.blocks.length > 0
          ? d.blocks
          : d.block
          ? [d.block]
          : [];
      if (addedBlocks.length > 0) {
        const addedIds = new Set(addedBlocks.map((blk) => blk.id));
        setOfflineBlocks(prev => [...prev.filter((blk) => !addedIds.has(blk.id)), ...addedBlocks]);
      }

      addAuditLog('OFFLINE_BOOKING_CREATED', 'BOOKING', savedId, `Offline slot booked by owner for ${bookingData.playerName}`);
      return { success: true, booking: newBooking };
    } catch (err) {
      console.error('Failed to persist offline booking:', err);
      return { success: false, message: 'Network error while saving offline booking.' };
    }
  };

  const markBalancePaid = (bookingId: string, paymentMode: 'CASH' | 'UPI' = 'CASH') => {
    setBookings(prev => prev.map(b => {
      if (b.id === bookingId) {
        return {
          ...b,
          balanceAmount: 0,
          paymentStatus: 'FULLY_PAID',
          advanceVerified: b.advanceAmount > 0 ? true : b.advanceVerified,
          paymentMode,
        };
      }
      return b;
    }));

    syncBookingPatch(bookingId, { action: 'MARK_BALANCE_PAID', paymentMode });

    addAuditLog('BOOKING_BALANCE_COLLECTED', 'BOOKING', bookingId, `Remaining balance collected (${paymentMode}) and marked fully paid.`);
  };

  // Offline Blocks & Slot Locks
  const addOfflineBlock = (block: Omit<OfflineBlock, 'id'>) => {
    const tempId = `block_${Date.now()}`;
    const newBlock: OfflineBlock = {
      ...block,
      id: tempId
    };
    setOfflineBlocks(prev => [...prev, newBlock]);

    fetch('/api/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(block),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.block) {
          setOfflineBlocks((prev) => prev.map((b) => (b.id === tempId ? d.block : b)));
        }
      })
      .catch((err) => console.error('Failed to persist block:', err));
  };

  const removeOfflineBlock = (id: string) => {
    setOfflineBlocks(prev => prev.filter(b => b.id !== id));
    fetch(`/api/blocks/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  };

  const lockSlotForMaintenance = async (lockData: {
    boxId: string;
    groundId: string;
    date: string;
    startTime: string;
    endTime: string;
    segments?: Array<{ startTime: string; endTime: string }>;
    reason: string;
  }): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch('/api/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lockData),
      });
      const d = await res.json();
      if (!res.ok || !d?.success || (!d.block && !Array.isArray(d.blocks))) {
        refreshBookings();
        return { success: false, message: d?.message || 'Could not lock slot.' };
      }

      const addedBlocks = Array.isArray(d.blocks) && d.blocks.length > 0 ? d.blocks : [d.block];
      setOfflineBlocks((prev) => [...prev, ...addedBlocks]);
      addAuditLog('SLOT_LOCKED', 'GROUND', lockData.groundId, `Slot ${lockData.date} ${lockData.startTime}-${lockData.endTime} locked: ${lockData.reason}`);
      return { success: true };
    } catch (err) {
      console.error('Failed to persist slot lock:', err);
      return { success: false, message: 'Network error while locking slot.' };
    }
  };

  const unlockSlot = (identifier: string) => {
    const matchingBlocks = offlineBlocks.filter(b => b.id === identifier);
    setOfflineBlocks(prev => prev.filter(b => b.id !== identifier));
    matchingBlocks.forEach((b) => {
      fetch(`/api/blocks/${encodeURIComponent(b.id)}`, { method: 'DELETE' })
        .then((res) => {
          if (!res.ok) refreshBookings();
        })
        .catch(() => refreshBookings());
    });

    const targetBookingId = identifier.replace('block_', '');
    const matchingBooking = bookings.find(b => b.id === identifier || b.id === targetBookingId);
    if (matchingBooking) {
      setBookings(prev => prev.map(b => {
        if (b.id === matchingBooking.id) {
          return { ...b, status: 'CANCELLED', cancellationReason: 'Slot released/unlocked by Owner' };
        }
        return b;
      }));
      syncBookingPatch(matchingBooking.id, { action: 'CANCEL', reason: 'Slot released/unlocked by Owner' });
    }
  };

  // Find Players
  const createAvailabilityPost = (post: Omit<AvailabilityPost, 'id' | 'playerId' | 'playerName' | 'createdAt' | 'status'> & { playerPhone?: string }): AvailabilityPost => {
    const tempId = `avail_${Date.now()}`;
    const newPost: AvailabilityPost = {
      ...post,
      id: tempId,
      playerId: currentUser.id,
      playerName: currentUser.name,
      playerPhone: post.playerPhone?.trim() || currentUser.phone,
      playerPhoto: currentUser.photoUrl,
      status: 'ACTIVE',
      createdAt: new Date().toISOString()
    };
    setAvailabilityPosts(prev => [newPost, ...prev]);

    fetch('/api/availability-posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(post),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.post) {
          setAvailabilityPosts((prev) => prev.map((p) => (p.id === tempId ? d.post : p)));
        }
      })
      .catch((err) => console.error('Failed to persist availability post:', err));

    return newPost;
  };

  const createTeamPost = (post: Omit<TeamPost, 'id' | 'captainId' | 'captainName' | 'createdAt' | 'status'> & { captainPhone?: string }): TeamPost => {
    const tempId = `teampost_${Date.now()}`;
    const newPost: TeamPost = {
      ...post,
      id: tempId,
      captainId: currentUser.id,
      captainName: currentUser.name,
      captainPhone: post.captainPhone?.trim() || currentUser.phone,
      status: 'OPEN',
      createdAt: new Date().toISOString()
    };
    setTeamPosts(prev => [newPost, ...prev]);

    fetch('/api/team-posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(post),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.post) {
          setTeamPosts((prev) => prev.map((p) => (p.id === tempId ? d.post : p)));
        }
      })
      .catch((err) => console.error('Failed to persist team post:', err));

    return newPost;
  };

  const sendJoinRequest = (req: Omit<JoinRequest, 'id' | 'senderId' | 'senderName' | 'senderPhone' | 'senderRole' | 'senderSkill' | 'createdAt' | 'status'>): JoinRequest => {
    const existingReq = joinRequests.find(r => r.senderId === currentUser.id && r.targetPostId === req.targetPostId && r.status !== 'REJECTED');
    if (existingReq) {
      return existingReq;
    }

    const tempId = `req_${Date.now()}`;
    const newReq: JoinRequest = {
      ...req,
      id: tempId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderPhone: currentUser.phone,
      senderRole: currentUser.playingRole,
      senderSkill: currentUser.skillLevel,
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };
    setJoinRequests(prev => [newReq, ...prev]);

    fetch('/api/join-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.request) {
          setJoinRequests((prev) => prev.map((r) => (r.id === tempId ? d.request : r)));
        }
      })
      .catch((err) => console.error('Failed to persist join request:', err));

    const notif: NotificationItem = {
      id: `notif_${Date.now()}`,
      userId: req.receiverId,
      title: 'New Player Join Request',
      message: `${currentUser.name} (${currentUser.phone}) sent a request to join your match!`,
      type: 'REQUEST',
      read: false,
      createdAt: new Date().toISOString()
    };
    setNotifications(prev => [notif, ...prev]);

    return newReq;
  };

  const updateAvailabilityPost = (id: string, updates: Partial<AvailabilityPost>) => {
    setAvailabilityPosts(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
    fetch(`/api/availability-posts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    }).catch((err) => console.error('Failed to update availability post:', err));
  };

  const updateAvailabilityPostStatus = (id: string, status: 'ACTIVE' | 'EXPIRED' | 'MATCHED') => {
    setAvailabilityPosts(prev => prev.map(p => p.id === id ? { ...p, status } : p));
    if (status === 'EXPIRED') {
      setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
    }
    fetch(`/api/availability-posts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch((err) => console.error('Failed to update availability post status:', err));
  };

  const deleteAvailabilityPost = (id: string) => {
    setAvailabilityPosts(prev => prev.filter(p => p.id !== id));
    setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
    fetch(`/api/availability-posts/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  };

  const updateTeamPost = (id: string, updates: Partial<TeamPost>) => {
    setTeamPosts(prev => prev.map(p => {
      if (p.id === id) {
        const updated = { ...p, ...updates };
        if (updated.neededPlayers <= 0 && updated.status === 'OPEN') {
          updated.status = 'FILLED';
        } else if (updated.neededPlayers > 0 && updated.status === 'FILLED' && updates.neededPlayers !== undefined) {
          updated.status = 'OPEN';
        }
        return updated;
      }
      return p;
    }));
    fetch(`/api/team-posts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    }).catch((err) => console.error('Failed to update team post:', err));
  };

  const updateTeamPostStatus = (id: string, status: 'OPEN' | 'FILLED' | 'CLOSED') => {
    setTeamPosts(prev => prev.map(p => p.id === id ? { ...p, status } : p));
    if (status === 'CLOSED') {
      setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
    }
    fetch(`/api/team-posts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch((err) => console.error('Failed to update team post status:', err));
  };

  const deleteTeamPost = (id: string) => {
    setTeamPosts(prev => prev.filter(p => p.id !== id));
    setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
    fetch(`/api/team-posts/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  };

  const respondJoinRequest = (requestId: string, status: 'ACCEPTED' | 'REJECTED', rejectMessage?: string) => {
    setJoinRequests(prev => prev.map(r => {
      if (r.id === requestId) {
        if (status === 'ACCEPTED' && r.postType === 'TEAM_POST') {
          setTeamPosts(tPosts => tPosts.map(tp => {
            if (tp.id === r.targetPostId) {
              const updatedNeeded = Math.max(0, tp.neededPlayers - 1);
              return {
                ...tp,
                neededPlayers: updatedNeeded,
                status: updatedNeeded === 0 ? 'FILLED' : 'OPEN'
              };
            }
            return tp;
          }));
        } else if (status === 'ACCEPTED' && r.postType === 'AVAILABILITY') {
          setAvailabilityPosts(aPosts => aPosts.map(ap => {
            if (ap.id === r.targetPostId) {
              return { ...ap, status: 'MATCHED' };
            }
            return ap;
          }));
        }
        return { ...r, status, rejectMessage };
      }
      return r;
    }));

    fetch(`/api/join-requests/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, rejectMessage }),
    }).catch((err) => console.error('Failed to respond join request:', err));
  };

  const deleteJoinRequest = (requestId: string) => {
    setJoinRequests(prev => prev.filter(r => r.id !== requestId));
    fetch(`/api/join-requests/${encodeURIComponent(requestId)}`, { method: 'DELETE' }).catch(() => {});
  };

  const clearResolvedIncomingRequests = (userId: string) => {
    setJoinRequests(prev => prev.filter(r => !(r.receiverId === userId && r.status !== 'PENDING')));
    fetch('/api/join-requests', { method: 'DELETE' }).catch(() => {});
  };

  // Teams & Challenges
  const createTeam = (teamData: Omit<Team, 'id' | 'captainId' | 'captainName' | 'captainPhone' | 'matchesPlayed' | 'matchesWon' | 'createdAt'>): Team => {
    const tempId = `team_${Date.now()}`;
    const newTeam: Team = {
      ...teamData,
      id: tempId,
      captainId: currentUser.id,
      captainName: currentUser.name,
      captainPhone: currentUser.phone,
      matchesPlayed: 0,
      matchesWon: 0,
      createdAt: new Date().toISOString()
    };
    setTeams(prev => [newTeam, ...prev]);

    fetch('/api/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(teamData),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.team) {
          setTeams((prev) => prev.map((t) => (t.id === tempId ? d.team : t)));
        }
      })
      .catch((err) => console.error('Failed to persist team:', err));

    return newTeam;
  };

  const createChallenge = (chal: Omit<Challenge, 'id' | 'fromCaptainName' | 'fromCaptainPhone' | 'status' | 'createdAt'>): Challenge => {
    const tempId = `chal_${Date.now()}`;
    const newChallenge: Challenge = {
      ...chal,
      id: tempId,
      fromCaptainName: currentUser.name,
      fromCaptainPhone: currentUser.phone,
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };
    setChallenges(prev => [newChallenge, ...prev]);

    fetch('/api/challenges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(chal),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.challenge) {
          setChallenges((prev) => prev.map((c) => (c.id === tempId ? d.challenge : c)));
        }
      })
      .catch((err) => console.error('Failed to persist challenge:', err));

    return newChallenge;
  };

  const respondChallenge = (challengeId: string, status: 'ACCEPTED' | 'DECLINED' | 'COUNTERED', counterDate?: string, counterTime?: string) => {
    setChallenges(prev => prev.map(c => {
      if (c.id === challengeId) {
        return {
          ...c,
          status,
          counterDate,
          counterTime
        };
      }
      return c;
    }));

    fetch(`/api/challenges/${encodeURIComponent(challengeId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, counterDate, counterTime }),
    }).catch((err) => console.error('Failed to respond challenge:', err));
  };

  const submitMatchScore = (challengeId: string, winnerTeamId: string, scoreA: string, scoreB: string) => {
    const chal = challenges.find((c) => c.id === challengeId);
    setChallenges(prev => prev.map(c => {
      if (c.id === challengeId) {
        return {
          ...c,
          status: 'COMPLETED',
          matchResult: {
            winnerTeamId,
            teamAScore: scoreA,
            teamBScore: scoreB,
            confirmedByA: true,
            confirmedByB: true,
          }
        };
      }
      return c;
    }));

    setTeams(prev => prev.map(t => {
      if (t.id === winnerTeamId) {
        return { ...t, matchesPlayed: t.matchesPlayed + 1, matchesWon: t.matchesWon + 1 };
      }
      if (chal && (t.id === chal.fromTeamId || t.id === chal.toTeamId)) {
        return { ...t, matchesPlayed: t.matchesPlayed + 1 };
      }
      return t;
    }));

    fetch(`/api/challenges/${encodeURIComponent(challengeId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'SCORE', winnerTeamId, scoreA, scoreB }),
    }).catch((err) => console.error('Failed to submit match score:', err));
  };

  // Reviews
  const addReview = (reviewData: Omit<Review, 'id' | 'playerId' | 'playerName' | 'createdAt'>) => {
    const tempId = `rev_${Date.now()}`;
    const newReview: Review = {
      ...reviewData,
      id: tempId,
      playerId: currentUser.id,
      playerName: currentUser.name,
      createdAt: new Date().toISOString()
    };
    setReviews(prev => [newReview, ...prev]);

    const allGroundReviews = [newReview, ...reviews.filter(r => r.groundId === reviewData.groundId)];
    const avg = allGroundReviews.reduce((sum, r) => sum + r.rating, 0) / allGroundReviews.length;
    setGrounds(prev => prev.map(g => g.id === reviewData.groundId ? {
      ...g,
      avgRating: Number(avg.toFixed(1)),
      totalReviews: allGroundReviews.length
    } : g));

    fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reviewData),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && d.review) {
          setReviews((prev) => prev.map((rv) => (rv.id === tempId ? d.review : rv)));
          if (d.groundStats) {
            setGrounds((prev) =>
              prev.map((g) =>
                g.id === reviewData.groundId
                  ? { ...g, avgRating: d.groundStats.avgRating, totalReviews: d.groundStats.totalReviews }
                  : g
              )
            );
          }
        }
      })
      .catch((err) => console.error('Failed to persist review:', err));
  };

  const replyToReview = (reviewId: string, reply: string) => {
    setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, ownerReply: reply } : r));
    fetch(`/api/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply }),
    }).catch((err) => console.error('Failed to persist review reply:', err));
  };

  const markNotificationRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  };

  const unreadCount = notifications.filter(n => !n.read && (n.userId === currentUser.id || currentUser.role === 'ADMIN')).length;

  return (
    <AppContext.Provider
      value={{
        currentUser,
        setCurrentUser: updateCurrentUser,
        availableRoles,
        setAvailableRoles,
        switchRole,
        isAuthenticated,
        setIsAuthenticated,
        isInitializing,
        isAuthModalOpen,
        setIsAuthModalOpen,
        logout,
        language,
        setLanguage,
        t: translations[language],
        localities,
        addLocality,
        grounds,
        addGround,
        updateGround,
        bookings,
        createBooking,
        createOfflineBooking,
        markBalancePaid,
        cancelBooking,
        verifyAdvancePayment,
        markBookingCompleted,
        markBookingRefunded,
        refreshBookings,
        offlineBlocks,
        addOfflineBlock,
        removeOfflineBlock,
        lockSlotForMaintenance,
        unlockSlot,
        availabilityPosts,
        createAvailabilityPost,
        updateAvailabilityPost,
        updateAvailabilityPostStatus,
        deleteAvailabilityPost,
        teamPosts,
        createTeamPost,
        updateTeamPost,
        updateTeamPostStatus,
        deleteTeamPost,
        joinRequests,
        sendJoinRequest,
        respondJoinRequest,
        deleteJoinRequest,
        clearResolvedIncomingRequests,
        teams,
        createTeam,
        challenges,
        createChallenge,
        respondChallenge,
        submitMatchScore,
        reviews,
        addReview,
        replyToReview,
        ledger,
        auditLogs,
        addAuditLog,
        notifications,
        markNotificationRead,
        unreadCount,
        hasUnsavedOwnerDraft,
        setHasUnsavedOwnerDraft,
        pendingNavHref,
        requestProtectedNavigation,
        clearPendingNavHref
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
