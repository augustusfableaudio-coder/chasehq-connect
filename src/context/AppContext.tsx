import React, { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

export interface UserProfile {
  name: string;
  email: string;
  paymentDetails: string;
  alias: string;
  domain: string;
  plan: "free" | "starter" | "pro";
}

interface NotificationSettings {
  emailNotifications: boolean;
  autoChase: boolean;
  defaultTone: "Polite" | "Friendly" | "Firm" | "Urgent";
}

export interface ScheduleRow {
  id: number;
  day: number;
  action: string;
  status: "sent" | "reminder-1" | "reminder-2" | "checkpoint";
}

export interface Integration {
  id: string;
  name: string;
  description: string;
  color: string;
  initial: string;
  connected: boolean;
  lastSynced?: string;
}

interface AppContextType {
  isAuthenticated: boolean;
  user: User | null;
  hasCompletedOnboarding: boolean;
  profile: UserProfile;
  notifications: NotificationSettings;
  schedule: ScheduleRow[];
  integrations: Integration[];
  signIn: () => void;
  signOut: () => void;
  completeOnboarding: (profileData?: Partial<UserProfile>) => void;
  restartOnboarding: () => void;
  updateProfile: (profile: UserProfile) => void;
  updateNotifications: (settings: NotificationSettings) => void;
  updateSchedule: (schedule: ScheduleRow[]) => void;
  toggleIntegration: (id: string) => void;
}

const DEFAULT_SCHEDULE: ScheduleRow[] = [
  { id: 1, day: 0, action: "Invoice sent", status: "sent" },
  { id: 2, day: 7, action: "Friendly reminder", status: "reminder-1" },
  { id: 3, day: 14, action: "Firm reminder", status: "reminder-2" },
  { id: 4, day: 21, action: "Formal notice — your approval needed", status: "checkpoint" },
];

const DEFAULT_INTEGRATIONS: Integration[] = [
  { id: "freshbooks", name: "FreshBooks", description: "Sync invoices automatically when marked as sent", color: "#1AB5D1", initial: "FB", connected: false },
  { id: "xero", name: "Xero", description: "Import approved invoices and track payment status", color: "#13B5EA", initial: "X", connected: false },
  { id: "quickbooks", name: "QuickBooks", description: "Connect to pull invoices and monitor overdue accounts", color: "#2BA01B", initial: "QB", connected: false },
  { id: "bonsai", name: "Bonsai", description: "Automatically trigger chase sequences on unpaid invoices", color: "#6C47FF", initial: "B", connected: false },
];

const DEFAULT_PROFILE: UserProfile = {
  name: "",
  email: "",
  paymentDetails: "",
  alias: "",
  domain: "",
  plan: "free",
};

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [notifications, setNotifications] = useState<NotificationSettings>(() => {
    const s = localStorage.getItem("notifications");
    return s ? JSON.parse(s) : { emailNotifications: true, autoChase: true, defaultTone: "Friendly" };
  });
  const [schedule, setSchedule] = useState<ScheduleRow[]>(() => {
    const s = localStorage.getItem("schedule");
    return s ? JSON.parse(s) : DEFAULT_SCHEDULE;
  });
  const [integrations] = useState<Integration[]>(DEFAULT_INTEGRATIONS);

  // Load profile from Supabase when user changes
  useEffect(() => {
    if (!user) return;

    async function loadProfile() {
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user!.id)
        .single();

      if (data) {
        const onboardingDone = !!data.domain || !!data.alias;
        setHasCompletedOnboarding(onboardingDone);
        setProfile({
          name: user!.user_metadata?.full_name || user!.email?.split("@")[0] || "",
          email: user!.email || "",
          paymentDetails: localStorage.getItem("paymentDetails") || "",
          alias: data.alias || "",
          domain: data.domain || "",
          plan: (data.plan as UserProfile["plan"]) || "free",
        });
      } else {
        // Profile row created by trigger — check onboarding via localStorage fallback
        const done = localStorage.getItem("hasCompletedOnboarding") === "true";
        setHasCompletedOnboarding(done);
        setProfile({
          name: user!.user_metadata?.full_name || user!.email?.split("@")[0] || "",
          email: user!.email || "",
          paymentDetails: "",
          alias: "",
          domain: "",
          plan: "free",
        });
      }
    }

    loadProfile();
  }, [user]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setIsAuthenticated(!!session?.user);
      if (!session?.user) {
        setHasCompletedOnboarding(false);
        setProfile(DEFAULT_PROFILE);
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setIsAuthenticated(!!session?.user);
    });

    return () => subscription.unsubscribe();
  }, []);

  function signIn() {}

  async function signOut() {
    await supabase.auth.signOut();
    setIsAuthenticated(false);
    setUser(null);
    setHasCompletedOnboarding(false);
    setProfile(DEFAULT_PROFILE);
    localStorage.removeItem("hasCompletedOnboarding");
  }

  async function completeOnboarding(profileData?: Partial<UserProfile>) {
    setHasCompletedOnboarding(true);
    localStorage.setItem("hasCompletedOnboarding", "true");

    if (user && profileData) {
      const domain = profileData.domain || "";
      const alias = domain ? `billing@${domain}` : "billing@chasehq.co";
      await supabase.from("profiles").upsert({
        id: user.id,
        domain,
        alias,
        terms_confirmed: profileData.plan !== undefined ? true : false,
      });
      setProfile((prev) => ({ ...prev, domain, alias, ...profileData }));
    }
  }

  function restartOnboarding() {
    setHasCompletedOnboarding(false);
    localStorage.setItem("hasCompletedOnboarding", "false");
  }

  function updateProfile(p: UserProfile) {
    setProfile(p);
    localStorage.setItem("paymentDetails", p.paymentDetails);
    if (user) {
      supabase.from("profiles").upsert({ id: user.id, domain: p.domain, alias: p.alias });
    }
  }

  function updateNotifications(n: NotificationSettings) {
    setNotifications(n);
    localStorage.setItem("notifications", JSON.stringify(n));
  }

  function updateSchedule(s: ScheduleRow[]) {
    setSchedule(s);
    localStorage.setItem("schedule", JSON.stringify(s));
  }

  function toggleIntegration(_id: string) {
    // Integrations are coming soon — UI only, no real toggle
  }

  return (
    <AppContext.Provider value={{
      isAuthenticated, user, hasCompletedOnboarding, profile, notifications, schedule, integrations,
      signIn, signOut, completeOnboarding, restartOnboarding, updateProfile, updateNotifications,
      updateSchedule, toggleIntegration,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
