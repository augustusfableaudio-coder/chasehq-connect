-- Add Checkpoint to invoice_status enum
ALTER TYPE public.invoice_status ADD VALUE IF NOT EXISTS 'Checkpoint';

-- Add jurisdiction and checkpoint_date to invoices
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS jurisdiction TEXT NOT NULL DEFAULT 'US',
  ADD COLUMN IF NOT EXISTS checkpoint_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD';

-- Create profiles table (extends auth.users with app-specific fields)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  alias TEXT,
  domain TEXT,
  late_fee_rate TEXT DEFAULT '1.5% per month',
  terms_confirmed BOOLEAN DEFAULT false,
  stripe_customer_id TEXT,
  plan TEXT NOT NULL DEFAULT 'free', -- 'free' | 'starter' | 'pro'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE USING (auth.uid() = id);

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-create profile row on new user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id)
  VALUES (NEW.id)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Create chase_events table
CREATE TABLE IF NOT EXISTS public.chase_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL, -- 'invoice_sent' | 'reminder_1' | 'reminder_2' | 'checkpoint_reached' | 'notice_sent' | 'paid'
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  email_subject TEXT,
  email_body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.chase_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their invoice chase events"
  ON public.chase_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices
      WHERE invoices.id = chase_events.invoice_id
        AND invoices.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert their invoice chase events"
  ON public.chase_events FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.invoices
      WHERE invoices.id = chase_events.invoice_id
        AND invoices.user_id = auth.uid()
    )
  );

-- Service-role policy for edge functions (chase cron runs as service role)
CREATE POLICY "Service role can manage chase events"
  ON public.chase_events FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Service role can update invoices"
  ON public.invoices FOR ALL
  USING (auth.role() = 'service_role');
