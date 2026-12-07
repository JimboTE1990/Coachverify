/**
 * Supabase Edge Function: health-check-lead-intake
 * Endpoint: https://YOUR_PROJECT.supabase.co/functions/v1/health-check-lead-intake
 *
 * Public endpoint - receives a completed Coach Business Health Check lead
 * (public/resources/health-check.html's CDHC_CONFIG.onLead) and records it
 * via service role. No login required; anyone taking the quiz is anonymous.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = [
  'https://www.coachdog.co.uk',
  'https://coachdog.co.uk',
  'https://coachverify.vercel.app',
  'http://localhost:3000',
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };
}

async function sendReportEmail({ to, firstName, reportId }: { to: string; firstName?: string | null; reportId: string }) {
  const apiKey = Deno.env.get('BREVO_API_KEY');
  if (!apiKey) {
    console.warn('[health-check-lead-intake] BREVO_API_KEY not set - skipping email send');
    return;
  }
  const appUrl = Deno.env.get('APP_URL') || 'https://coachdog.co.uk';
  const reportUrl = `${appUrl}/resources/health-check.html?report=${reportId}`;
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      'accept': 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: Deno.env.get('BREVO_SENDER_NAME') || 'CoachDog',
        email: Deno.env.get('BREVO_SENDER_EMAIL'),
      },
      to: [{ email: to }],
      subject: 'Your Coach Business Health Check report',
      htmlContent: `
        <p>Hi ${firstName || 'there'},</p>
        <p>Thanks for completing the Coach Business Health Check. Your full report - your coach
        archetype, business health score, and your 90-day plan - is ready to view any time.</p>
        <p><a href="${reportUrl}">View your full report</a></p>
        <p>From there you can also download it as a PDF to keep.</p>
      `,
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Brevo API error (${response.status}): ${body}`);
  }
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { firstName, email, marketingOptIn, archetype, stickingPoint, stage, overall, areas, sides, completedAt, source } = body;

    if (!email) {
      return new Response(
        JSON.stringify({ error: 'Missing required field: email' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: inserted, error } = await adminClient.from('health_check_leads').insert({
      first_name: firstName ?? null,
      email,
      marketing_opt_in: !!marketingOptIn,
      archetype: archetype ?? null,
      sticking_point: stickingPoint ?? null,
      stage: stage ?? null,
      overall: overall ?? null,
      areas: areas ?? null,
      sides: sides ?? null,
      completed_at: completedAt ?? null,
      source: source ?? null,
    }).select('id').single();

    if (error) {
      console.error('[health-check-lead-intake] Error recording lead:', error);
      throw error;
    }

    try {
      await sendReportEmail({ to: email, firstName, reportId: inserted.id });
    } catch (emailError) {
      // Non-critical - the lead is already recorded and the on-screen report
      // already showed regardless of whether the email goes out.
      console.error('[health-check-lead-intake] Failed to send report email:', emailError);
    }

    return new Response(
      JSON.stringify({ ok: true }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('[health-check-lead-intake] Error:', error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : 'Failed to record lead',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
