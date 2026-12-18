import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api, setAuthToken } from '../lib/api';
import type { ConversationItem, UserPublic } from '../types/rentnest';

interface AuthContextValue {
  user: UserPublic | null;
  token: string | null;
  socket: Socket | null;
  isConnected: boolean;
  wishlistIds: Set<string>;
  unreadTotal: number;
  setSession: (token: string, user: UserPublic) => void;
  refreshUser: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  toggleWishlist: (propertyId: string) => Promise<boolean>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<Set<string>>(new Set());
  const [unreadTotal, setUnreadTotal] = useState(0);

  const refreshWishlist = useCallback(async () => {
    if (!token || user?.role !== 'tenant') {
      setWishlistIds(new Set());
      return;
    }
    try {
      const res = await api.get<{ properties: { id: string }[] }>('/wishlist');
      setWishlistIds(new Set(res.data.properties.map((p) => p.id)));
    } catch {
      setWishlistIds(new Set());
    }
  }, [token, user?.role]);

  const refreshUnreadCount = useCallback(async () => {
    if (!token || (user?.role !== 'tenant' && user?.role !== 'owner')) {
      setUnreadTotal(0);
      return;
    }
    try {
      const res = await api.get<{ conversations: ConversationItem[] }>('/conversations');
      const total = res.data.conversations.reduce((sum, c) => sum + (Number(c.unread_count) || 0), 0);
      setUnreadTotal(total);
    } catch {
      setUnreadTotal(0);
    }
  }, [token, user?.role]);

  const setSession = useCallback((nextToken: string, nextUser: UserPublic) => {
    setAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.get<{ user: UserPublic }>('/auth/me');
      setUser(res.data.user);
    } catch {
      setAuthToken(null);
      setToken(null);
      setUser(null);
    }
  }, [token]);

  const logout = useCallback(() => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    setWishlistIds(new Set());
    setUnreadTotal(0);
  }, []);

  const toggleWishlist = useCallback(
    async (propertyId: string): Promise<boolean> => {
      if (!token || user?.role !== 'tenant') {
        return false;
      }
      const currentlySaved = wishlistIds.has(propertyId);
      if (currentlySaved) {
        await api.delete(`/wishlist/${propertyId}`);
        setWishlistIds((prev) => {
          const next = new Set(prev);
          next.delete(propertyId);
          return next;
        });
        return false;
      } else {
        await api.post(`/wishlist/${propertyId}`);
        setWishlistIds((prev) => new Set(prev).add(propertyId));
        return true;
      }
    },
    [token, user?.role, wishlistIds]
  );

  // Sync wishlist and unread count on login
  useEffect(() => {
    if (token && user) {
      refreshWishlist();
      refreshUnreadCount();
    }
  }, [token, user, refreshWishlist, refreshUnreadCount]);

  // Connect Socket.IO when authenticated
  useEffect(() => {
    if (!token || !user) {
      setSocket(null);
      setIsConnected(false);
      return;
    }

    const s = io({
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    s.on('connect', () => setIsConnected(true));
    s.on('disconnect', () => setIsConnected(false));
    s.on('conversation:update', () => {
      refreshUnreadCount();
    });

    setSocket(s);

    return () => {
      s.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, [token, user?.id, refreshUnreadCount]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        socket,
        isConnected,
        wishlistIds,
        unreadTotal,
        setSession,
        refreshUser,
        refreshWishlist,
        refreshUnreadCount,
        toggleWishlist,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
