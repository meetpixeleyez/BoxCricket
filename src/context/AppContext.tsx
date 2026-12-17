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
import {
  MOCK_USERS,
  MOCK_GROUNDS,
  MOCK_BOOKINGS,
  MOCK_AVAILABILITY_POSTS,
  MOCK_TEAM_POSTS,
  MOCK_TEAMS,
  MOCK_CHALLENGES,
  MOCK_REVIEWS,
  MOCK_LEDGER,
  normalizeAmenity
} from '@/lib/mockData';
import { translations, Language } from '@/lib/translations';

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
  addGround: (ground: Omit<Ground, 'id' | 'createdAt' | 'avgRating' | 'totalReviews'>) => Ground;
  updateGround: (id: string, updates: Partial<Ground>) => void;
  toggleGroundStatus: (id: string, status: 'VERIFIED' | 'SUSPENDED' | 'PENDING') => void;
  
  // Bookings
  bookings: Booking[];
  createBooking: (bookingData: {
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
    totalAmount: number;
    advanceAmount: number;
    balanceAmount: number;
    playerName: string;
    playerPhone: string;
    paymentMode?: 'CASH' | 'UPI';
    notes?: string;
  }) => Booking;
  markBalancePaid: (bookingId: string) => void;
  cancelBooking: (bookingId: string, reason: string) => { refundAmount: number; refundPercent: number };
  verifyAdvancePayment: (bookingId: string, received: boolean) => void;
  markBookingCompleted: (bookingId: string) => void;
  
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
    reason: string;
  }) => void;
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
    return MOCK_USERS[0];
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
            homeArea: profile?.homeArea || 'Adajan',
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
          // If server says unauthenticated and no explicit client auth
          if (typeof window !== 'undefined') {
            const savedAuth = localStorage.getItem('boxkhel_auth');
            if (savedAuth !== 'true') {
              setIsAuthenticated(false);
            }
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
        if (data?.success && Array.isArray(data.grounds) && data.grounds.length > 0) {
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
  }, []);

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {}
    setIsAuthenticated(false);
    setAvailableRoles(['PLAYER']);
    if (typeof window !== 'undefined') {
      localStorage.setItem('boxkhel_auth', 'false');
      localStorage.removeItem('boxkhel_user');
      localStorage.removeItem('boxkhel_roles');
    }
  };

  // Global Localities Catalog for Surat
  const DEFAULT_SURAT_LOCALITIES = [
    'Mota Varachha',
    'Adajan',
    'Vesu',
    'Katargam',
    'Pal',
    'Palanpur',
    'Althan',
    'Jahangirpura',
    'Dumas Road',
    'Rander',
    'Varachha',
    'Udhna',
    'Ghod Dod Road',
    'Piplod',
    'Bhatar',
    'Sarthana',
    'Amroli',
    'Kamrej'
  ];

  const [localities, setLocalities] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_localities');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return DEFAULT_SURAT_LOCALITIES;
  });

  const addLocality = (rawName: string): { name: string; alreadyExisted: boolean } => {
    const trimmed = rawName.trim();
    if (!trimmed) return { name: '', alreadyExisted: false };

    // Standardize title-casing e.g. "mota varachha" -> "Mota Varachha"
    const formatted = trimmed
      .split(/\s+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');

    // Strict Case-insensitive duplicate check!
    const existing = localities.find(loc => loc.toLowerCase() === formatted.toLowerCase());
    if (existing) {
      return { name: existing, alreadyExisted: true };
    }

    const updated = [...localities, formatted];
    setLocalities(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('boxkhel_localities', JSON.stringify(updated));
    }
    return { name: formatted, alreadyExisted: false };
  };

  const [grounds, setGrounds] = useState<Ground[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_grounds');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((g: Ground) => ({
              ...g,
              amenities: Array.from(new Set((g.amenities || []).map(normalizeAmenity).filter(Boolean)))
            }));
          }
        } catch (e) {}
      }
    }
    return MOCK_GROUNDS;
  });

  const [bookings, setBookings] = useState<Booking[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_bookings');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return MOCK_BOOKINGS;
  });

  const [offlineBlocks, setOfflineBlocks] = useState<OfflineBlock[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_offline_blocks');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return [
      {
        id: 'block_sample_1',
        boxId: 'box_1_a',
        groundId: 'ground_1',
        date: '2026-10-01',
        startTime: '18:00',
        endTime: '19:00',
        reason: 'Local Tournament Phone Booking'
      }
    ];
  });

  const [availabilityPosts, setAvailabilityPosts] = useState<AvailabilityPost[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_avail_posts');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return MOCK_AVAILABILITY_POSTS;
  });

  const [teamPosts, setTeamPosts] = useState<TeamPost[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_team_posts');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return MOCK_TEAM_POSTS;
  });

  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_join_requests');
      if (saved) {
        try {
          const parsed: JoinRequest[] = JSON.parse(saved);
          const seen = new Set<string>();
          const deduped: JoinRequest[] = [];
          for (const r of parsed) {
            const key = `${r.senderId}_${r.targetPostId}_${r.status}`;
            if (!seen.has(key)) {
              seen.add(key);
              deduped.push(r);
            }
          }
          return deduped;
        } catch (e) {}
      }
    }
    return [
      {
        id: 'req_1',
        targetPostId: 'teampost_1',
        postType: 'TEAM_POST',
        senderId: 'user_player_2',
        senderName: 'Chirag Shah',
        senderPhone: '9824011223',
        senderRole: 'BATSMAN',
        senderSkill: 'INTERMEDIATE',
        receiverId: 'user_player_1',
        message: 'Hi Hardik bhai, I am nearby LP Savani, can join your match at 9 PM!',
        status: 'PENDING',
        createdAt: '2026-09-30T13:00:00Z'
      }
    ];
  });

  const [teams, setTeams] = useState<Team[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_teams');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return MOCK_TEAMS;
  });

  const [challenges, setChallenges] = useState<Challenge[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_challenges');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return MOCK_CHALLENGES;
  });

  const [reviews, setReviews] = useState<Review[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_reviews');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return MOCK_REVIEWS;
  });

  const [ledger, setLedger] = useState<PlatformFeeLedger[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_ledger');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return MOCK_LEDGER;
  });

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('boxkhel_audit');
      if (saved) try { return JSON.parse(saved); } catch (e) {}
    }
    return [
      {
        id: 'audit_1',
        adminId: 'user_admin_1',
        adminName: 'BoxKhel Admin',
        action: 'GROUND_VERIFIED',
        entityType: 'GROUND',
        entityId: 'ground_1',
        details: 'Admin verified Kings Box Cricket Arena and activated online booking.',
        timestamp: '2026-08-01T09:00:00Z'
      }
    ];
  });

  const [notifications, setNotifications] = useState<NotificationItem[]>([
    {
      id: 'notif_1',
      userId: 'user_player_1',
      title: 'Upcoming Match Tonight!',
      message: 'Your slot at Kings Box Cricket Arena (Box A) starts at 9:00 PM.',
      type: 'BOOKING',
      read: false,
      createdAt: '2026-09-30T14:00:00Z'
    },
    {
      id: 'notif_2',
      userId: 'user_owner_1',
      title: 'New Booking & Advance UTR',
      message: 'Hardik Patel booked Box A for tonight. Advance ₹270 received via UPI.',
      type: 'PAYMENT',
      read: false,
      createdAt: '2026-09-30T10:05:00Z'
    }
  ]);

  // Sync state to LocalStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('boxkhel_grounds', JSON.stringify(grounds));
      localStorage.setItem('boxkhel_bookings', JSON.stringify(bookings));
      localStorage.setItem('boxkhel_offline_blocks', JSON.stringify(offlineBlocks));
      localStorage.setItem('boxkhel_avail_posts', JSON.stringify(availabilityPosts));
      localStorage.setItem('boxkhel_team_posts', JSON.stringify(teamPosts));
      localStorage.setItem('boxkhel_join_requests', JSON.stringify(joinRequests));
      localStorage.setItem('boxkhel_teams', JSON.stringify(teams));
      localStorage.setItem('boxkhel_challenges', JSON.stringify(challenges));
      localStorage.setItem('boxkhel_reviews', JSON.stringify(reviews));
      localStorage.setItem('boxkhel_ledger', JSON.stringify(ledger));
      localStorage.setItem('boxkhel_audit', JSON.stringify(auditLogs));
      localStorage.setItem('boxkhel_localities', JSON.stringify(localities));
    }
  }, [grounds, bookings, offlineBlocks, availabilityPosts, teamPosts, joinRequests, teams, challenges, reviews, ledger, auditLogs, localities]);

  // Auto-complete bookings and sync past slots automatically when end time passes
  useEffect(() => {
    const autoSyncSlotLifecycles = () => {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      const todayStr = `${y}-${m}-${d}`;
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      setBookings(prev => {
        let hasChanges = false;
        const updated = prev.map(b => {
          if (b.status === 'CONFIRMED') {
            const [eh, em] = b.endTime.split(':').map(Number);
            let endMinutes = (eh || 0) * 60 + (em || 0);
            if (eh === 0 || b.endTime === '00:00' || b.endTime === '01:00' || b.endTime === '02:00') {
              endMinutes = (eh + 24) * 60 + (em || 0);
            }

            const isFinished = b.date < todayStr || (b.date === todayStr && endMinutes <= currentMinutes);
            if (isFinished) {
              hasChanges = true;
              return { ...b, status: 'COMPLETED' as const };
            }
          }
          return b;
        });
        return hasChanges ? updated : prev;
      });
    };

    autoSyncSlotLifecycles();
    const interval = setInterval(autoSyncSlotLifecycles, 30000); // sync every 30s
    return () => clearInterval(interval);
  }, []);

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
        homeArea: profile?.homeArea || 'Adajan',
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
      adminId: currentUser.role === 'ADMIN' ? currentUser.id : 'user_admin_1',
      adminName: currentUser.role === 'ADMIN' ? currentUser.name : 'System Admin',
      action,
      entityType,
      entityId,
      details,
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [newLog, ...prev]);
  };

  // Ground Operations
  const addGround = (groundData: Omit<Ground, 'id' | 'createdAt' | 'avgRating' | 'totalReviews'>): Ground => {
    const tempId = `ground_${Date.now()}`;
    const newGround: Ground = {
      ...groundData,
      id: tempId,
      avgRating: 5.0,
      totalReviews: 0,
      createdAt: new Date().toISOString()
    };
    setGrounds(prev => [newGround, ...prev]);
    addAuditLog('GROUND_CREATED', 'GROUND', newGround.id, `Ground "${newGround.name}" registered in ${newGround.area}`);

    fetch('/api/grounds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(groundData),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data.ground) {
          setGrounds((prev) => prev.map((g) => (g.id === tempId ? data.ground : g)));
        }
      })
      .catch((err) => console.error('Failed to persist new ground:', err));

    return newGround;
  };

  const updateGround = (id: string, updates: Partial<Ground>) => {
    const sanitizedUpdates = { ...updates };
    if (sanitizedUpdates.amenities) {
      sanitizedUpdates.amenities = Array.from(
        new Set(sanitizedUpdates.amenities.map(normalizeAmenity).filter(Boolean))
      );
    }

    setGrounds(prev => prev.map(g => g.id === id ? { ...g, ...sanitizedUpdates } : g));
    addAuditLog('GROUND_UPDATED', 'GROUND', id, `Ground settings updated`);

    fetch(`/api/grounds/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizedUpdates),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data.ground) {
          setGrounds((prev) => prev.map((g) => (g.id === id ? data.ground : g)));
        }
      })
      .catch((err) => console.error('Failed to persist ground update:', err));
  };

  const toggleGroundStatus = (id: string, status: 'VERIFIED' | 'SUSPENDED' | 'PENDING') => {
    setGrounds(prev => prev.map(g => g.id === id ? { ...g, status } : g));
    addAuditLog(`GROUND_${status}`, 'GROUND', id, `Ground status changed to ${status}`);

    fetch(`/api/grounds/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch((err) => console.error('Failed to update ground status:', err));
  };

  // Booking Operations
  const createBooking = (bookingData: {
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
    totalAmount: number;
    advanceAmount: number;
    balanceAmount: number;
    paymentStatus: 'UNPAID' | 'ADVANCE_PAID' | 'FULLY_PAID';
    utr?: string;
    refundPolicySnapshot: RefundTier[];
  }): Booking => {
    const id = `BK-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newBooking: Booking = {
      id,
      ...bookingData,
      playerId: currentUser.id,
      playerName: currentUser.name,
      playerPhone: currentUser.phone,
      status: 'CONFIRMED', // Auto-confirm per Section 4.4 & 12
      advanceVerified: bookingData.advanceAmount > 0 ? true : false,
      createdAt: new Date().toISOString()
    };

    setBookings(prev => [newBooking, ...prev]);

    // Send notifications to Player and Owner
    const ground = grounds.find(g => g.id === bookingData.groundId);
    if (ground) {
      const ownerNotif: NotificationItem = {
        id: `notif_${Date.now()}_owner`,
        userId: ground.ownerId,
        title: `New Confirmed Booking: ${bookingData.boxName}`,
        message: `${currentUser.name} (${currentUser.phone}) booked slot ${bookingData.date} ${bookingData.startTime}-${bookingData.endTime}. Total: ₹${bookingData.totalAmount}`,
        type: 'BOOKING',
        read: false,
        createdAt: new Date().toISOString()
      };
      setNotifications(prev => [ownerNotif, ...prev]);
    }

    return newBooking;
  };

  const cancelBooking = (bookingId: string, reason: string): { refundAmount: number; refundPercent: number } => {
    const booking = bookings.find(b => b.id === bookingId);
    if (!booking) return { refundAmount: 0, refundPercent: 0 };

    // Calculate hours before start
    const matchDateTime = new Date(`${booking.date}T${booking.startTime}:00`);
    const now = new Date();
    const diffHours = (matchDateTime.getTime() - now.getTime()) / (1000 * 60 * 60);

    let refundPercent = 0;
    const sortedTiers = [...(booking.refundPolicySnapshot || [])].sort((a, b) => b.hoursBefore - a.hoursBefore);

    for (const tier of sortedTiers) {
      if (diffHours >= tier.hoursBefore) {
        refundPercent = tier.refundPercent;
        break;
      }
    }

    // Refund is on the advance amount paid
    const refundAmount = Math.round((booking.advanceAmount * refundPercent) / 100);

    setBookings(prev => prev.map(b => {
      if (b.id === bookingId) {
        return {
          ...b,
          status: 'CANCELLED',
          paymentStatus: refundAmount > 0 ? 'REFUND_DUE' : b.paymentStatus,
          cancellationReason: reason,
          refundAmount: refundAmount
        };
      }
      return b;
    }));

    addAuditLog('BOOKING_CANCELLED', 'BOOKING', bookingId, `Cancelled. Refund calculated: ₹${refundAmount} (${refundPercent}%)`);
    return { refundAmount, refundPercent };
  };

  const verifyAdvancePayment = (bookingId: string, received: boolean) => {
    setBookings(prev => prev.map(b => {
      if (b.id === bookingId) {
        if (received) {
          return { ...b, advanceVerified: true, paymentStatus: 'ADVANCE_PAID' };
        } else {
          // If marked not received, booking cancels and dispute is raised
          return { ...b, status: 'CANCELLED', cancellationReason: 'Owner flagged advance payment as NOT received in bank' };
        }
      }
      return b;
    }));
  };

  const markBookingCompleted = (bookingId: string) => {
    const booking = bookings.find(b => b.id === bookingId);
    if (!booking) return;

    setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: 'COMPLETED', paymentStatus: 'FULLY_PAID' } : b));

    // Accrue 5% platform fee for owner
    const ground = grounds.find(g => g.id === booking.groundId);
    const owner = MOCK_USERS.find(u => u.id === ground?.ownerId);
    const isFeeFree = owner?.feeFreeUntil && new Date(owner.feeFreeUntil) > new Date();

    const feeAmount = Math.round((booking.totalAmount * 5) / 100);
    const newLedgerItem: PlatformFeeLedger = {
      id: `led_${Date.now()}`,
      ownerId: ground?.ownerId || 'user_owner_1',
      ownerName: ground?.ownerName || 'Turf Owner',
      bookingId: booking.id,
      groundName: booking.groundName,
      bookingAmount: booking.totalAmount,
      feePercent: 5,
      feeAmount,
      status: isFeeFree ? 'WAIVED' : 'ACCRUED',
      periodMonth: booking.date.slice(0, 7),
      createdAt: new Date().toISOString()
    };

    setLedger(prev => [newLedgerItem, ...prev]);
  };

  // Offline Bookings & Balance Collection
  const createOfflineBooking = (bookingData: {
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
    totalAmount: number;
    advanceAmount: number;
    balanceAmount: number;
    playerName: string;
    playerPhone: string;
    paymentMode?: 'CASH' | 'UPI';
    notes?: string;
  }): Booking => {
    const id = `BK-OFF-${Date.now().toString().slice(-6)}`;
    const newBooking: Booking = {
      id,
      boxId: bookingData.boxId,
      boxName: bookingData.boxName,
      groundId: bookingData.groundId,
      groundName: bookingData.groundName,
      groundArea: bookingData.groundArea,
      groundPhone: bookingData.groundPhone,
      groundAddress: bookingData.groundAddress,
      playerId: `offline_customer_${Date.now()}`,
      playerName: bookingData.playerName,
      playerPhone: bookingData.playerPhone,
      date: bookingData.date,
      startTime: bookingData.startTime,
      endTime: bookingData.endTime,
      totalAmount: bookingData.totalAmount,
      advanceAmount: bookingData.advanceAmount,
      balanceAmount: bookingData.balanceAmount,
      paymentStatus: bookingData.balanceAmount <= 0 ? 'FULLY_PAID' : (bookingData.advanceAmount > 0 ? 'ADVANCE_PAID' : 'UNPAID'),
      status: 'CONFIRMED',
      refundPolicySnapshot: [],
      utr: bookingData.paymentMode === 'UPI' ? 'UPI-OFFLINE-COLLECT' : 'CASH-AT-TURF',
      advanceVerified: true,
      bookingSource: 'OFFLINE',
      paymentMode: bookingData.paymentMode || 'CASH',
      notes: bookingData.notes,
      createdAt: new Date().toISOString()
    };

    setBookings(prev => [newBooking, ...prev]);

    // Also register in offlineBlocks to ensure instant sync across all slot pickers
    const blockRecord: OfflineBlock = {
      id: `block_${newBooking.id}`,
      boxId: bookingData.boxId,
      groundId: bookingData.groundId,
      date: bookingData.date,
      startTime: bookingData.startTime,
      endTime: bookingData.endTime,
      reason: `Offline Walk-in: ${bookingData.playerName} (${bookingData.playerPhone})`
    };
    setOfflineBlocks(prev => [...prev, blockRecord]);

    addAuditLog('OFFLINE_BOOKING_CREATED', 'BOOKING', id, `Offline slot booked by owner for ${bookingData.playerName}`);
    return newBooking;
  };

  const markBalancePaid = (bookingId: string) => {
    setBookings(prev => prev.map(b => {
      if (b.id === bookingId) {
        return {
          ...b,
          balanceAmount: 0,
          paymentStatus: 'FULLY_PAID'
        };
      }
      return b;
    }));
    addAuditLog('BOOKING_BALANCE_COLLECTED', 'BOOKING', bookingId, `Remaining balance collected and marked fully paid.`);
  };

  // Offline Blocks & Slot Locks
  const addOfflineBlock = (block: Omit<OfflineBlock, 'id'>) => {
    const newBlock: OfflineBlock = {
      ...block,
      id: `block_${Date.now()}`
    };
    setOfflineBlocks(prev => [...prev, newBlock]);
  };

  const removeOfflineBlock = (id: string) => {
    setOfflineBlocks(prev => prev.filter(b => b.id !== id));
  };

  const lockSlotForMaintenance = (lockData: {
    boxId: string;
    groundId: string;
    date: string;
    startTime: string;
    endTime: string;
    reason: string;
  }) => {
    const newBlock: OfflineBlock = {
      id: `lock_${Date.now()}`,
      boxId: lockData.boxId,
      groundId: lockData.groundId,
      date: lockData.date,
      startTime: lockData.startTime,
      endTime: lockData.endTime,
      reason: lockData.reason || 'Maintenance'
    };
    setOfflineBlocks(prev => [...prev, newBlock]);
    addAuditLog('SLOT_LOCKED', 'GROUND', lockData.groundId, `Slot ${lockData.date} ${lockData.startTime}-${lockData.endTime} locked: ${lockData.reason}`);
  };

  const unlockSlot = (identifier: string) => {
    // Check if identifier is an offline block id
    setOfflineBlocks(prev => prev.filter(b => b.id !== identifier && !b.id.includes(identifier)));
    // Also if it's an offline booking, allow cancelling it
    setBookings(prev => prev.map(b => {
      if (b.id === identifier || b.id === identifier.replace('block_', '')) {
        return { ...b, status: 'CANCELLED', cancellationReason: 'Slot released/unlocked by Owner' };
      }
      return b;
    }));
  };

  // Find Players
  const createAvailabilityPost = (post: Omit<AvailabilityPost, 'id' | 'playerId' | 'playerName' | 'createdAt' | 'status'> & { playerPhone?: string }): AvailabilityPost => {
    const newPost: AvailabilityPost = {
      ...post,
      id: `avail_${Date.now()}`,
      playerId: currentUser.id,
      playerName: currentUser.name,
      playerPhone: post.playerPhone?.trim() || currentUser.phone,
      playerPhoto: currentUser.photoUrl,
      status: 'ACTIVE',
      createdAt: new Date().toISOString()
    };
    setAvailabilityPosts(prev => [newPost, ...prev]);
    return newPost;
  };

  const createTeamPost = (post: Omit<TeamPost, 'id' | 'captainId' | 'captainName' | 'createdAt' | 'status'> & { captainPhone?: string }): TeamPost => {
    const newPost: TeamPost = {
      ...post,
      id: `teampost_${Date.now()}`,
      captainId: currentUser.id,
      captainName: currentUser.name,
      captainPhone: post.captainPhone?.trim() || currentUser.phone,
      status: 'OPEN',
      createdAt: new Date().toISOString()
    };
    setTeamPosts(prev => [newPost, ...prev]);
    return newPost;
  };

  const sendJoinRequest = (req: Omit<JoinRequest, 'id' | 'senderId' | 'senderName' | 'senderPhone' | 'senderRole' | 'senderSkill' | 'createdAt' | 'status'>): JoinRequest => {
    // Check if an active/pending request already exists to prevent duplicates
    const existingReq = joinRequests.find(r => r.senderId === currentUser.id && r.targetPostId === req.targetPostId && r.status !== 'REJECTED');
    if (existingReq) {
      return existingReq;
    }

    const newReq: JoinRequest = {
      ...req,
      id: `req_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderPhone: currentUser.phone,
      senderRole: currentUser.playingRole,
      senderSkill: currentUser.skillLevel,
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };
    setJoinRequests(prev => [newReq, ...prev]);

    // Send notification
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
  };

  const updateAvailabilityPostStatus = (id: string, status: 'ACTIVE' | 'EXPIRED' | 'MATCHED') => {
    setAvailabilityPosts(prev => prev.map(p => p.id === id ? { ...p, status } : p));
    if (status === 'EXPIRED') {
      setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
    }
  };

  const deleteAvailabilityPost = (id: string) => {
    setAvailabilityPosts(prev => prev.filter(p => p.id !== id));
    setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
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
  };

  const updateTeamPostStatus = (id: string, status: 'OPEN' | 'FILLED' | 'CLOSED') => {
    setTeamPosts(prev => prev.map(p => p.id === id ? { ...p, status } : p));
    if (status === 'CLOSED') {
      setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
    }
  };

  const deleteTeamPost = (id: string) => {
    setTeamPosts(prev => prev.filter(p => p.id !== id));
    setJoinRequests(prev => prev.filter(r => r.targetPostId !== id));
  };

  const respondJoinRequest = (requestId: string, status: 'ACCEPTED' | 'REJECTED', rejectMessage?: string) => {
    setJoinRequests(prev => prev.map(r => {
      if (r.id === requestId) {
        // If accepted on a team post, decrement neededPlayers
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
  };

  const deleteJoinRequest = (requestId: string) => {
    setJoinRequests(prev => prev.filter(r => r.id !== requestId));
  };

  const clearResolvedIncomingRequests = (userId: string) => {
    setJoinRequests(prev => prev.filter(r => !(r.receiverId === userId && r.status !== 'PENDING')));
  };

  // Teams & Challenges
  const createTeam = (teamData: Omit<Team, 'id' | 'captainId' | 'captainName' | 'captainPhone' | 'matchesPlayed' | 'matchesWon' | 'createdAt'>): Team => {
    const newTeam: Team = {
      ...teamData,
      id: `team_${Date.now()}`,
      captainId: currentUser.id,
      captainName: currentUser.name,
      captainPhone: currentUser.phone,
      matchesPlayed: 0,
      matchesWon: 0,
      createdAt: new Date().toISOString()
    };
    setTeams(prev => [newTeam, ...prev]);
    return newTeam;
  };

  const createChallenge = (chal: Omit<Challenge, 'id' | 'fromCaptainName' | 'fromCaptainPhone' | 'status' | 'createdAt'>): Challenge => {
    const newChallenge: Challenge = {
      ...chal,
      id: `chal_${Date.now()}`,
      fromCaptainName: currentUser.name,
      fromCaptainPhone: currentUser.phone,
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };
    setChallenges(prev => [newChallenge, ...prev]);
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
  };

  const submitMatchScore = (challengeId: string, winnerTeamId: string, scoreA: string, scoreB: string) => {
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

    // Update teams stats
    setTeams(prev => prev.map(t => {
      if (t.id === winnerTeamId) {
        return { ...t, matchesPlayed: t.matchesPlayed + 1, matchesWon: t.matchesWon + 1 };
      }
      return t;
    }));
  };

  // Reviews
  const addReview = (reviewData: Omit<Review, 'id' | 'playerId' | 'playerName' | 'createdAt'>) => {
    const newReview: Review = {
      ...reviewData,
      id: `rev_${Date.now()}`,
      playerId: currentUser.id,
      playerName: currentUser.name,
      createdAt: new Date().toISOString()
    };
    setReviews(prev => [newReview, ...prev]);

    // Recalculate average rating for ground
    const allGroundReviews = [newReview, ...reviews.filter(r => r.groundId === reviewData.groundId)];
    const avg = allGroundReviews.reduce((sum, r) => sum + r.rating, 0) / allGroundReviews.length;
    setGrounds(prev => prev.map(g => g.id === reviewData.groundId ? {
      ...g,
      avgRating: Number(avg.toFixed(1)),
      totalReviews: allGroundReviews.length
    } : g));
  };

  const replyToReview = (reviewId: string, reply: string) => {
    setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, ownerReply: reply } : r));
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
        toggleGroundStatus,
        bookings,
        createBooking,
        createOfflineBooking,
        markBalancePaid,
        cancelBooking,
        verifyAdvancePayment,
        markBookingCompleted,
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
        unreadCount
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
