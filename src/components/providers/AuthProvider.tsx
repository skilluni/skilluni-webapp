"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { User } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";
import { resolveAvatarId, type AvatarId } from "../../lib/avatars";
import { useRouter, usePathname } from "next/navigation";

export interface Profile {
  id: string;
  name: string;
  username: string;
  email: string;
  institution: "School" | "University" | "Independent";
  board_of_study: string | null;
  course: string | null;
  class: string | null;
  school_name: string | null;
  university_name: string | null;
  avatar_id: AvatarId;
  created_at: string;
  updated_at: string;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const activeId = useRef<string | undefined>(undefined);
  const router = useRouter();
  const pathname = usePathname();

  const fetchProfile = async (account: User) => {
    const userId = account.id;
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

      if (activeId.current !== userId) return;
      if (error) {
        console.error("Error fetching user profile:", error.message);
        setProfile(null);
      } else {
        setProfile({ ...data, avatar_id: resolveAvatarId(data.avatar_id, account.user_metadata?.avatar_id) });
      }
    } catch (err) {
      if (activeId.current !== userId) return;
      console.error("Failed to fetch profile:", err);
      setProfile(null);
    }
  };

  const refreshProfile = async () => {
    if (user) {
      await fetchProfile(user);
    }
  };

  const signOut = async () => {
    setLoading(true);
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setLoading(false);
  };

  useEffect(() => {
    // The SDK sends INITIAL_SESSION on mount, followed by account changes.
    let timer: ReturnType<typeof setTimeout>;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        clearTimeout(timer);
        const id = session?.user.id;
        if (activeId.current !== id) {
          setProfile(null);
          setLoading(Boolean(id));
        }
        activeId.current = id;
        setUser(session?.user ?? null);
        if (!session?.user) {
          setLoading(false);
          return;
        }
        // Wait for the SDK's auth lock to be released before querying the profile.
        timer = setTimeout(() => {
          void fetchProfile(session.user).finally(() => {
            if (activeId.current === id) setLoading(false);
          });
        }, 0);
      }
    );
    return () => {
      clearTimeout(timer);
      activeId.current = undefined;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!loading && user && profile && !profile.name && pathname !== "/signup") {
      router.push("/signup");
    }
  }, [user, profile, loading, pathname, router]);

  return (
    <AuthContext.Provider value={{ user, profile, loading, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

const defaultAuthContext: AuthContextType = {
  user: null,
  profile: null,
  loading: false,
  signOut: async () => {},
  refreshProfile: async () => {},
};

export function useAuth() {
  const context = useContext(AuthContext);
  return context || defaultAuthContext;
}
