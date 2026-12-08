/**
 * Supabase Edge Function: admin-health-check-leads
 *
 * Lists health_check_leads rows for the admin dashboard. Uses
 * SUPABASE_SERVICE_ROLE_KEY so it bypasses RLS - the admin dashboard's
 * "auth" is just a shared password, not a real Supabase login, so it can't
 * rely on RLS policies scoped to the authenticated role.
 *
 * Auth: requires x-admin-password header matching ADMIN_PASSWORD env var.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = [
  'https://www.coachdog.co.uk',
  'https://coachdog.co.uk',
  'https://coachverify.vercel.app',
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-password',
  };
}

serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const adminPassword = Deno.env.get('ADMIN_PASSWORD');
  const providedPassword = req.headers.get('x-admin-password');
  if (!adminPassword || providedPassword !== adminPassword) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const { data, error } = await supabase
    .from('health_check_leads')
    .select('id, first_name, email, marketing_opt_in, archetype, sticking_point, stage, overall, areas, sides, completed_at, source, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const leads = data ?? [];

  // Flag which leads already have a CoachDog account, so the admin can tell
  // genuine new prospects apart from existing coaches who just tried the tool.
  const { data: coachRows } = await supabase.from('coaches').select('email');
  const coachEmails = new Set((coachRows ?? []).map((c: { email: string | null }) => (c.email || '').toLowerCase()));
  const leadsWithStatus = leads.map((lead: { email: string | null }) => ({
    ...lead,
    is_existing_coach: coachEmails.has((lead.email || '').toLowerCase()),
  }));

  return new Response(JSON.stringify({ leads: leadsWithStatus }), {
    status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
