import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "@/context/AppContext";
import { ChevronLeft, ArrowRight, Check, FileText, Plus } from "lucide-react";

const TOTAL_STEPS = 3;

export default function OnboardingScreen() {
  const navigate = useNavigate();
  const { completeOnboarding } = useApp();

  const [step, setStep] = useState(0);

  // Step 1 — Billing identity
  const [domain, setDomain] = useState("");

  // Step 2 — Payment terms
  const [termsConfirmed, setTermsConfirmed] = useState<boolean | null>(null);

  // Step 3 — Invoice entry method
  const [entryMethod, setEntryMethod] = useState<"connect" | "manual" | null>(null);

  const progress = ((step + 1) / TOTAL_STEPS) * 100;

  const alias = domain.trim() ? `billing@${domain.trim().replace(/^https?:\/\//, "")}` : "billing@chasehq.co";

  function canAdvance() {
    if (step === 0) return true; // domain is optional (uses default)
    if (step === 1) return termsConfirmed !== null;
    if (step === 2) return entryMethod !== null;
    return false;
  }

  function back() {
    if (step > 0) setStep((s) => s - 1);
  }

  async function finish() {
    await completeOnboarding({ domain: domain.trim() });
    if (entryMethod === "connect") {
      navigate("/settings", { replace: true });
    } else {
      navigate("/invoices", { replace: true, state: { openNew: true } });
    }
  }

  return (
    <div className="h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 pt-[env(safe-area-inset-top,16px)] pb-3">
        <button
          onClick={back}
          className={`w-9 h-9 rounded-lg border border-border flex items-center justify-center transition-opacity ${step > 0 ? "opacity-100" : "opacity-0 pointer-events-none"}`}
        >
          <ChevronLeft className="w-4 h-4 text-muted-foreground" />
        </button>
        <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
          <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
        </div>
        <span className="text-xs text-muted-foreground w-9 text-right">{step + 1}/{TOTAL_STEPS}</span>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto px-5 pb-8">
        <div className="bg-card border border-border rounded-2xl p-5 mt-2">

          {/* Step 1 — Billing identity */}
          {step === 0 && (
            <div>
              <span className="text-xs font-semibold text-primary uppercase tracking-wider">Step 1 of 3</span>
              <h2 className="text-xl font-bold text-foreground mt-2 mb-1">Your billing identity</h2>
              <p className="text-sm text-muted-foreground mb-5">
                Your clients will receive chase emails from a professional billing address. Enter your domain or use our default.
              </p>
              <div className="mb-4">
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Your domain <span className="text-muted-foreground font-normal">(optional)</span></label>
                <input
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="yourname.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-muted text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div className="bg-muted border border-border rounded-xl px-4 py-3 mb-5">
                <p className="text-xs text-muted-foreground mb-0.5">Your clients will receive mail from</p>
                <p className="text-sm font-semibold text-foreground font-mono">{alias}</p>
                {!domain.trim() && (
                  <p className="text-xs text-muted-foreground mt-1">No domain? We'll use billing.chasehq.co</p>
                )}
              </div>
              <button
                onClick={() => setStep(1)}
                className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-3.5 rounded-xl font-semibold text-sm"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Step 2 — Payment terms */}
          {step === 1 && (
            <div>
              <span className="text-xs font-semibold text-primary uppercase tracking-wider">Step 2 of 3</span>
              <h2 className="text-xl font-bold text-foreground mt-2 mb-1">Payment terms</h2>
              <p className="text-sm text-muted-foreground mb-5">
                ChaseHQ's formal notice step cites your payment terms. Do your contracts include a due date and late fee clause?
              </p>
              <div className="flex flex-col gap-2.5 mb-6">
                <button
                  onClick={() => setTermsConfirmed(true)}
                  className={`text-left p-4 rounded-xl border-[1.5px] transition-colors ${termsConfirmed === true ? "border-primary bg-accent" : "border-border bg-card"}`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center shrink-0 mt-0.5 ${termsConfirmed === true ? "bg-primary border-primary" : "border-border"}`}>
                      {termsConfirmed === true && <Check className="w-3 h-3 text-primary-foreground" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Yes — my contracts include a due date and late fee</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Enables the full chase sequence including the formal notice step</p>
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => setTermsConfirmed(false)}
                  className={`text-left p-4 rounded-xl border-[1.5px] transition-colors ${termsConfirmed === false ? "border-primary bg-accent" : "border-border bg-card"}`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center shrink-0 mt-0.5 ${termsConfirmed === false ? "bg-primary border-primary" : "border-border"}`}>
                      {termsConfirmed === false && <Check className="w-3 h-3 text-primary-foreground" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Not yet — I need to sort this first</p>
                      <p className="text-xs text-muted-foreground mt-0.5">We'll run the friendly and firm reminders; formal notice stays paused until you're ready</p>
                    </div>
                  </div>
                </button>
              </div>
              <button
                onClick={() => setStep(2)}
                disabled={termsConfirmed === null}
                className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-3.5 rounded-xl font-semibold text-sm disabled:opacity-50"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Step 3 — Invoice entry method */}
          {step === 2 && (
            <div>
              <span className="text-xs font-semibold text-primary uppercase tracking-wider">Step 3 of 3</span>
              <h2 className="text-xl font-bold text-foreground mt-2 mb-1">How will you add invoices?</h2>
              <p className="text-sm text-muted-foreground mb-5">
                You can import from your invoicing tool or create invoices directly in ChaseHQ.
              </p>
              <div className="flex flex-col gap-2.5 mb-6">
                <button
                  onClick={() => setEntryMethod("connect")}
                  className={`text-left p-4 rounded-xl border-[1.5px] transition-colors ${entryMethod === "connect" ? "border-primary bg-accent" : "border-border bg-card"}`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center shrink-0 mt-0.5 ${entryMethod === "connect" ? "bg-primary border-primary" : "border-border"}`}>
                      {entryMethod === "connect" && <Check className="w-3 h-3 text-primary-foreground" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Connect FreshBooks, Xero, QuickBooks, or Bonsai</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Import unpaid invoices and keep status in sync</p>
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => setEntryMethod("manual")}
                  className={`text-left p-4 rounded-xl border-[1.5px] transition-colors ${entryMethod === "manual" ? "border-primary bg-accent" : "border-border bg-card"}`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center shrink-0 mt-0.5 ${entryMethod === "manual" ? "bg-primary border-primary" : "border-border"}`}>
                      {entryMethod === "manual" && <Check className="w-3 h-3 text-primary-foreground" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">I'll create invoices directly in ChaseHQ</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Quick to get started — takes about 30 seconds per invoice</p>
                    </div>
                  </div>
                </button>
              </div>
              <button
                onClick={finish}
                disabled={entryMethod === null}
                className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-3.5 rounded-xl font-semibold text-sm disabled:opacity-50"
              >
                {entryMethod === "connect" ? (
                  <><FileText className="w-4 h-4" /> Go to Integrations</>
                ) : (
                  <><Plus className="w-4 h-4" /> Go to Dashboard</>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
