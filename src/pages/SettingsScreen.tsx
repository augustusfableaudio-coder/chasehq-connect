import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp, type ScheduleRow } from "@/context/AppContext";
import { ChevronDown, ChevronUp, RefreshCw, LogOut, Plus, Trash2, Mail, Loader2, Zap, CreditCard, ExternalLink } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useGmailConnection } from "@/hooks/useGmailConnection";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type SectionKey = "profile" | "notifications" | "schedule" | "integrations" | "billing" | null;

function CollapsibleSection({ title, subtitle, badge, isOpen, onToggle, children }: {
  title: string; subtitle: string; badge?: React.ReactNode; isOpen: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className={`bg-card border rounded-2xl overflow-hidden transition-colors ${isOpen ? "border-primary" : "border-border"}`}>
      <button onClick={onToggle} className="w-full flex items-center justify-between p-4 text-left">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-foreground">{title}</p>
            {badge}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        </div>
        {isOpen ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
      </button>
      {isOpen && <div className="border-t border-border p-4">{children}</div>}
    </div>
  );
}

function ProfileSection({ profile, updateProfile }: {
  profile: { name: string; email: string; paymentDetails: string; alias: string; domain: string };
  updateProfile: (p: any) => void;
}) {
  const [name, setName] = useState(profile.name);
  const [paymentDetails, setPaymentDetails] = useState(profile.paymentDetails);
  const [saved, setSaved] = useState(false);

  function handleSave() {
    updateProfile({ ...profile, name, paymentDetails });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1 block">Display name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-muted text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
      </div>
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1 block">Email</label>
        <input value={profile.email} disabled className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-muted text-sm text-muted-foreground cursor-not-allowed" />
      </div>
      {profile.alias && (
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1 block">Billing alias</label>
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-border bg-muted">
            <span className="text-sm text-foreground font-mono flex-1">{profile.alias}</span>
            <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: "#DCFCE7", color: "#16A34A" }}>Active</span>
          </div>
        </div>
      )}
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1 block">Default payment details</label>
        <textarea value={paymentDetails} onChange={(e) => setPaymentDetails(e.target.value)} rows={2} placeholder="Bank transfer · Account: 12345678" className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-muted text-sm text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/30" />
        <p className="text-[10px] text-muted-foreground mt-1">Pre-filled in new invoices</p>
      </div>
      <div className="flex justify-end">
        <button onClick={handleSave} className={`px-5 py-2 rounded-xl text-sm font-semibold text-primary-foreground ${saved ? "bg-[#16A34A]" : "bg-primary"}`}>
          {saved ? "Saved ✓" : "Save"}
        </button>
      </div>
    </div>
  );
}

function NotificationsSection({ notifications, updateNotifications }: {
  notifications: { emailNotifications: boolean; autoChase: boolean; defaultTone: string }; updateNotifications: (n: any) => void;
}) {
  const tones = ["Polite", "Friendly", "Firm", "Urgent"];
  return (
    <div className="flex flex-col gap-4">
      {[
        { label: "Email notifications", sub: "Receive updates about invoice activity", key: "emailNotifications" as const },
        { label: "Auto-chase", sub: "Automatically send follow-ups on schedule", key: "autoChase" as const },
      ].map((item) => (
        <div key={item.key} className="flex items-center justify-between">
          <div className="flex-1 pr-4">
            <p className="text-sm font-medium text-foreground">{item.label}</p>
            <p className="text-xs text-muted-foreground">{item.sub}</p>
          </div>
          <Switch
            checked={notifications[item.key]}
            onCheckedChange={(checked) => updateNotifications({ ...notifications, [item.key]: checked })}
          />
        </div>
      ))}
      <div>
        <p className="text-xs font-medium text-muted-foreground mb-2">Default tone</p>
        <div className="flex flex-wrap gap-2">
          {tones.map((t) => (
            <button
              key={t}
              onClick={() => updateNotifications({ ...notifications, defaultTone: t })}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                notifications.defaultTone === t
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-background text-muted-foreground border-border hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ScheduleSection({ schedule, updateSchedule }: { schedule: ScheduleRow[]; updateSchedule: (s: ScheduleRow[]) => void }) {
  function updateRow(idx: number, patch: Partial<ScheduleRow>) {
    updateSchedule(schedule.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  function removeRow(idx: number) {
    updateSchedule(schedule.filter((_, i) => i !== idx));
  }
  function addRow() {
    const lastDay = schedule.length > 0 ? Math.max(...schedule.map((r) => r.day)) : 0;
    updateSchedule([...schedule, { id: Date.now(), day: lastDay + 7, action: "New reminder", status: "reminder-2" }]);
  }

  return (
    <div className="flex flex-col gap-2">
      {schedule.map((row, i) => (
        <div key={row.id} className="flex items-center gap-2 p-2.5 bg-muted rounded-xl">
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground">Day</span>
            <input
              type="number"
              min={0}
              value={row.day}
              onChange={(e) => updateRow(i, { day: parseInt(e.target.value) || 0 })}
              className="w-14 px-2 py-1 text-xs font-bold text-primary bg-background border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <input
            type="text"
            value={row.action}
            onChange={(e) => updateRow(i, { action: e.target.value })}
            className="flex-1 px-2.5 py-1.5 text-sm text-foreground bg-background border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button onClick={() => removeRow(i)} className="p-1.5 text-muted-foreground hover:text-destructive transition-colors" aria-label="Remove step">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <button
        onClick={addRow}
        className="mt-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border border-dashed border-border text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> Add follow-up step
      </button>
      <p className="text-[10px] text-muted-foreground mt-1">Emails send Tuesday–Thursday, 9–11am in the client's timezone</p>
    </div>
  );
}

function IntegrationsSection() {
  const INTEGRATIONS = [
    { id: "freshbooks", name: "FreshBooks", color: "#1AB5D1", initial: "FB", description: "Sync invoices automatically when marked as sent" },
    { id: "xero", name: "Xero", color: "#13B5EA", initial: "X", description: "Import approved invoices and track payment status" },
    { id: "quickbooks", name: "QuickBooks", color: "#2BA01B", initial: "QB", description: "Connect to pull invoices and monitor overdue accounts" },
    { id: "bonsai", name: "Bonsai", color: "#6C47FF", initial: "B", description: "Automatically trigger chase sequences on unpaid invoices" },
  ];

  return (
    <div>
      <div className="rounded-xl border border-border bg-muted px-4 py-3 mb-4">
        <p className="text-xs text-muted-foreground">Accounting integrations are coming soon. Add invoices directly in ChaseHQ for now.</p>
      </div>
      <div className="-mx-4 -mb-4">
        {INTEGRATIONS.map((integ) => (
          <div key={integ.id} className="flex items-center gap-3 py-3 px-4 border-b border-border last:border-0 opacity-60">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0" style={{ backgroundColor: integ.color }}>
              {integ.initial}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground">{integ.name}</p>
              <p className="text-xs text-muted-foreground">{integ.description}</p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-medium border border-border text-muted-foreground shrink-0">Soon</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BillingSection({ plan, user }: { plan: string; user: any }) {
  const [loading, setLoading] = useState<"starter" | "pro" | null>(null);

  const PLANS = [
    {
      id: "starter" as const,
      name: "Starter",
      price: "$29/mo",
      features: ["Unlimited invoices", "Gmail billing alias", "Day 7 + Day 14 auto-chase"],
    },
    {
      id: "pro" as const,
      name: "Pro",
      price: "$79/mo",
      features: ["Everything in Starter", "Day 21 formal notice checkpoint", "Jurisdiction-aware legal text", "Accounting tool integrations (soon)"],
    },
  ];

  async function handleUpgrade(planId: "starter" | "pro") {
    if (!user) { toast.error("Not signed in"); return; }
    setLoading(planId);
    try {
      const { data, error } = await supabase.functions.invoke("create-checkout-session", {
        body: { plan: planId },
      });

      if (error || !data?.url) {
        toast.error(error?.message || "Failed to start checkout");
        return;
      }

      // Open Stripe Checkout in browser
      window.open(data.url, "_blank");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {plan !== "free" && (
        <div className="rounded-xl px-4 py-3 border" style={{ backgroundColor: "#DCFCE7", borderColor: "#86EFAC" }}>
          <p className="text-sm font-semibold" style={{ color: "#16A34A" }}>
            {plan === "pro" ? "Pro plan" : "Starter plan"} — active
          </p>
          <p className="text-xs mt-0.5" style={{ color: "#16A34A", opacity: 0.8 }}>
            Manage your subscription in the Stripe billing portal.
          </p>
        </div>
      )}

      {plan === "free" && (
        <div className="rounded-xl px-4 py-3 mb-1 bg-muted border border-border">
          <p className="text-xs text-muted-foreground">You're on the free plan. Upgrade to start chasing invoices automatically.</p>
        </div>
      )}

      {PLANS.map((p) => {
        const isCurrent = plan === p.id;
        const isUpgrade = plan === "free" || (plan === "starter" && p.id === "pro");
        return (
          <div key={p.id} className={`rounded-2xl border p-4 ${isCurrent ? "border-primary bg-accent/30" : "border-border bg-card"}`}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-foreground">{p.name}</p>
                  {isCurrent && (
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-primary text-primary-foreground">Current</span>
                  )}
                </div>
                <p className="text-base font-bold text-primary mt-0.5">{p.price}</p>
              </div>
              {!isCurrent && isUpgrade && (
                <button
                  onClick={() => handleUpgrade(p.id)}
                  disabled={loading === p.id}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60"
                >
                  {loading === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  {loading === p.id ? "Loading…" : "Upgrade"}
                </button>
              )}
            </div>
            <ul className="flex flex-col gap-1.5">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <p className="text-[10px] text-muted-foreground text-center">3-day free trial · Cancel anytime</p>
    </div>
  );
}

export default function SettingsScreen() {
  const navigate = useNavigate();
  const { profile, notifications, schedule, updateProfile, updateNotifications, updateSchedule, signOut, restartOnboarding, user } = useApp();
  const [openSection, setOpenSection] = useState<SectionKey>(null);
  const { gmail, loading: gmailLoading, connectGmail, disconnectGmail } = useGmailConnection();
  const [gmailConnecting, setGmailConnecting] = useState(false);

  function toggleSection(key: SectionKey) {
    setOpenSection((prev) => (prev === key ? null : key));
  }

  function handleSignOut() {
    signOut();
    navigate("/auth", { replace: true });
  }

  function handleRestartOnboarding() {
    restartOnboarding();
    navigate("/onboarding", { replace: true });
  }

  async function handleConnectGmail() {
    setGmailConnecting(true);
    const result = await connectGmail();
    if (result.error) {
      toast.error(result.error);
      setGmailConnecting(false);
    }
  }

  async function handleDisconnectGmail() {
    await disconnectGmail();
    toast.success("Gmail disconnected");
  }

  const planBadge = profile.plan !== "free" ? (
    <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold" style={{ backgroundColor: "#FDF3E3", color: "#8A6020" }}>
      {profile.plan === "pro" ? "Pro" : "Starter"}
    </span>
  ) : null;

  return (
    <div className="flex-1 overflow-auto pb-24">
      <div className="px-5 pt-5">
        <h1 className="text-xl font-bold text-foreground mb-4">Settings</h1>

        <div className="flex flex-col gap-3">
          {/* Gmail Connection Card */}
          <div className="bg-card border border-border rounded-2xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-destructive/10 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-destructive" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground">Gmail</p>
                {gmailLoading ? (
                  <p className="text-xs text-muted-foreground">Checking connection…</p>
                ) : gmail.connected ? (
                  <p className="text-xs text-primary">Connected as {gmail.email}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">Connect to send follow-ups from your Gmail</p>
                )}
              </div>
              {gmailLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : gmail.connected ? (
                <button onClick={handleDisconnectGmail} className="px-3 py-1.5 rounded-lg text-xs font-medium bg-destructive/10 text-destructive">
                  Disconnect
                </button>
              ) : (
                <button onClick={handleConnectGmail} disabled={gmailConnecting} className="px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-primary-foreground disabled:opacity-50">
                  {gmailConnecting ? "Connecting…" : "Connect"}
                </button>
              )}
            </div>
          </div>

          <CollapsibleSection
            title="Billing"
            subtitle={profile.plan === "free" ? "Free plan · Upgrade to automate chasing" : `${profile.plan === "pro" ? "Pro" : "Starter"} plan active`}
            badge={planBadge}
            isOpen={openSection === "billing"}
            onToggle={() => toggleSection("billing")}
          >
            <BillingSection plan={profile.plan} user={user} />
          </CollapsibleSection>

          <CollapsibleSection
            title="Profile"
            subtitle={`${profile.name || profile.email}${profile.alias ? ` · ${profile.alias}` : ""}`}
            isOpen={openSection === "profile"}
            onToggle={() => toggleSection("profile")}
          >
            <ProfileSection profile={profile} updateProfile={updateProfile} />
          </CollapsibleSection>

          <CollapsibleSection
            title="Notifications & Chasing"
            subtitle="Email alerts and auto-follow-up settings"
            isOpen={openSection === "notifications"}
            onToggle={() => toggleSection("notifications")}
          >
            <NotificationsSection notifications={notifications} updateNotifications={updateNotifications} />
          </CollapsibleSection>

          <CollapsibleSection
            title="Follow-Up Schedule"
            subtitle="Day 7 · Day 14 · Day 21 formal notice"
            isOpen={openSection === "schedule"}
            onToggle={() => toggleSection("schedule")}
          >
            <ScheduleSection schedule={schedule} updateSchedule={updateSchedule} />
          </CollapsibleSection>

          <CollapsibleSection
            title="Integrations"
            subtitle="Accounting tools — coming soon"
            isOpen={openSection === "integrations"}
            onToggle={() => toggleSection("integrations")}
          >
            <IntegrationsSection />
          </CollapsibleSection>
        </div>

        <div className="flex items-center justify-center gap-3 mt-8 mb-4">
          <button onClick={handleRestartOnboarding} className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <RefreshCw className="w-3.5 h-3.5" /> Restart setup
          </button>
          <span className="w-1 h-1 rounded-full bg-muted-foreground" />
          <button onClick={handleSignOut} className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
