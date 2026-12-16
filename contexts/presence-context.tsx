"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "./auth-context";

export type UserStatus = "online" | "reading" | "offline";

interface UserPresence {
  userId: string;
  status: UserStatus;
  lastSeen: string;
}

type PresenceContextType = {
  onlineUsers: Map<string, UserPresence>;
  getUserStatus: (userId: string) => UserStatus;
  setStatus: (status: UserStatus) => Promise<boolean>;
  isLoading: boolean;
};

const PresenceContext = createContext<PresenceContextType | undefined>(
  undefined
);

const HEARTBEAT_INTERVAL = 30000; // 30 seconds
const FETCH_INTERVAL = 60000; // 60 seconds
const ONLINE_THRESHOLD = 2 * 60 * 1000; // 2 minutes
const LOCAL_STATUS_KEY = "koinon_presence_status";
const SESSION_REFRESH_KEY = "koinon_is_refresh";

function formatSupabaseError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const e = err as {
      message?: string;
      code?: string;
      details?: string;
      hint?: string;
    };
    const parts = [
      e.message,
      e.code ? `code=${e.code}` : undefined,
      e.details ? `details=${e.details}` : undefined,
      e.hint ? `hint=${e.hint}` : undefined,
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(" | ");
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return String(err);
}

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [onlineUsers, setOnlineUsers] = useState<Map<string, UserPresence>>(
    new Map()
  );
  const [isLoading, setIsLoading] = useState(true);
  const supabase = useMemo(() => createClient(), []);
  const currentStatusRef = useRef<UserStatus | null>(null);
  const [hasLoadedStatus, setHasLoadedStatus] = useState(false);

  const updatePresence = useCallback(async () => {
    if (!user) return;
    const currentStatus = currentStatusRef.current;
    if (!currentStatus || currentStatus === "offline") return;

    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          last_seen: new Date().toISOString(),
          status: currentStatus,
        })
        .eq("id", user.id);

      if (error) {
        console.error("Failed to update presence:", formatSupabaseError(error));
      }
    } catch (error) {
      console.error("Failed to update presence:", formatSupabaseError(error));
    }
  }, [user, supabase]);

  useEffect(() => {
    let isActive = true;

    const loadCurrentStatus = async () => {
      if (!user) {
        if (isActive) {
          currentStatusRef.current = null;
          setHasLoadedStatus(true);
        }
        return;
      }

      try {
        currentStatusRef.current = null;

        const isRefresh = sessionStorage.getItem(SESSION_REFRESH_KEY);
        if (isRefresh) {
          sessionStorage.removeItem(SESSION_REFRESH_KEY);
        }

        const storedPreference = localStorage.getItem(LOCAL_STATUS_KEY);

        if (storedPreference === "online") {
          currentStatusRef.current = "online";

          const { error: updateError } = await supabase
            .from("profiles")
            .update({
              status: "online",
              last_seen: new Date().toISOString(),
            })
            .eq("id", user.id);

          if (updateError) {
            console.error(
              "Failed to restore online status:",
              formatSupabaseError(updateError)
            );
          }

          if (isActive) {
            setHasLoadedStatus(true);
          }
          return;
        }

        const { data, error } = await supabase
          .from("profiles")
          .select("status")
          .eq("id", user.id)
          .maybeSingle();

        if (error) {
          console.error(
            "Failed to load current status:",
            formatSupabaseError(error)
          );
          if (isActive) {
            currentStatusRef.current = "offline";
          }
          return;
        }

        if (isActive) {
          const persistedStatus = data?.status as UserStatus | null;
          if (
            persistedStatus === "online" ||
            persistedStatus === "reading" ||
            persistedStatus === "offline"
          ) {
            currentStatusRef.current = persistedStatus;
          } else {
            currentStatusRef.current = "offline";
          }
        }
      } catch (error) {
        console.error(
          "Failed to load current status:",
          formatSupabaseError(error)
        );
        if (isActive) {
          currentStatusRef.current = "offline";
        }
      } finally {
        if (isActive) {
          setHasLoadedStatus(true);
        }
      }
    };

    setHasLoadedStatus(false);
    loadCurrentStatus();

    return () => {
      isActive = false;
    };
  }, [user, supabase]);

  const fetchOnlineUsers = useCallback(async () => {
    try {
      const threshold = new Date(Date.now() - ONLINE_THRESHOLD).toISOString();

      const { data, error } = await supabase
        .from("profiles")
        .select("id, status, last_seen")
        .gte("last_seen", threshold);

      if (error) {
        console.error(
          "Failed to fetch online users:",
          formatSupabaseError(error)
        );
        return;
      }

      const newOnlineUsers = new Map<string, UserPresence>();
      data?.forEach((profile) => {
        newOnlineUsers.set(profile.id, {
          userId: profile.id,
          status: (profile.status as UserStatus) ?? "offline",
          lastSeen: profile.last_seen ?? "",
        });
      });

      setOnlineUsers(newOnlineUsers);
    } catch (error) {
      console.error(
        "Failed to fetch online users:",
        formatSupabaseError(error)
      );
    } finally {
      setIsLoading(false);
    }
  }, [supabase]);

  const getUserStatus = useCallback(
    (userId: string): UserStatus => {
      const presence = onlineUsers.get(userId);
      if (!presence) return "offline";
      if (presence.status === "offline") return "offline";
      if (!presence.lastSeen) return "offline";

      const lastSeenTime = new Date(presence.lastSeen).getTime();
      const isRecent = Date.now() - lastSeenTime < ONLINE_THRESHOLD;

      if (!isRecent) return "offline";
      return presence.status === "reading" ? "reading" : "online";
    },
    [onlineUsers]
  );

  const setStatus = useCallback(
    async (status: UserStatus) => {
      if (!user) return false;

      try {
        const now = new Date().toISOString();
        const { data, error } = await supabase
          .from("profiles")
          .update({
            status,
            last_seen: now,
          })
          .eq("id", user.id)
          .select("id");

        if (error || !data || data.length === 0) {
          console.error("Failed to set status:", formatSupabaseError(error));
          return false;
        }

        currentStatusRef.current = status;

        if (status === "online") {
          localStorage.setItem(LOCAL_STATUS_KEY, status);
        } else if (status === "offline") {
          localStorage.removeItem(LOCAL_STATUS_KEY);
        }

        setOnlineUsers((prev) => {
          const newMap = new Map(prev);
          newMap.set(user.id, {
            userId: user.id,
            status,
            lastSeen: now,
          });
          return newMap;
        });
        return true;
      } catch (error) {
        console.error("Failed to set status:", formatSupabaseError(error));
        return false;
      }
    },
    [user, supabase]
  );

  useEffect(() => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    if (!hasLoadedStatus) {
      return;
    }

    updatePresence();
    fetchOnlineUsers();

    const heartbeatInterval = setInterval(updatePresence, HEARTBEAT_INTERVAL);
    const fetchInterval = setInterval(fetchOnlineUsers, FETCH_INTERVAL);

    return () => {
      clearInterval(heartbeatInterval);
      clearInterval(fetchInterval);
    };
  }, [user, hasLoadedStatus, updatePresence, fetchOnlineUsers]);

  useEffect(() => {
    if (!user || !hasLoadedStatus) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (currentStatusRef.current !== "offline") {
          updatePresence();
        }
        fetchOnlineUsers();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user, hasLoadedStatus, updatePresence, fetchOnlineUsers]);

  useEffect(() => {
    if (!user || !hasLoadedStatus) return;

    const handleBeforeUnload = () => {
      const currentStatus = currentStatusRef.current;
      sessionStorage.setItem(SESSION_REFRESH_KEY, "true");

      if (currentStatus === "offline") return;

      const body = JSON.stringify({ status: "offline" });
      navigator.sendBeacon(
        "/api/presence",
        new Blob([body], { type: "application/json" })
      );
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [user, hasLoadedStatus]);

  return (
    <PresenceContext.Provider
      value={{ onlineUsers, getUserStatus, setStatus, isLoading }}
    >
      {children}
    </PresenceContext.Provider>
  );
}

export function usePresence() {
  const context = useContext(PresenceContext);
  if (context === undefined) {
    throw new Error("usePresence must be used within a PresenceProvider");
  }
  return context;
}
