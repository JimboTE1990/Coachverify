import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle, Infinity, ArrowRight, ShieldCheck, Link2, MessageSquare, Users2, Sparkles, Briefcase, Ticket,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { SUBSCRIPTION_CONSTANTS } from '../constants/subscription';
import { ProductReviewWidget } from '../components/ProductReviewWidget';

// ── Scroll-reveal hook (same pattern as pages/events/StrategyNotResolutions.tsx) ──
const useScrollReveal = (threshold = 0.12) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); obs.disconnect(); }
    }, { threshold });
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);
  return { ref, visible };
};

const Reveal: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => {
  const { ref, visible } = useScrollReveal();
  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'} ${className}`}
    >
      {children}
    </div>
  );
};

// Counts up from 0 to `end` once the number scrolls into view - a small
// "pop" touch for the hero stats strip.
const CountUp: React.FC<{ end: number; prefix?: string; suffix?: string; duration?: number }> = ({
  end, prefix = '', suffix = '', duration = 1200,
}) => {
  const { ref, visible } = useScrollReveal(0.5);
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setValue(Math.round(end * (1 - Math.pow(1 - progress, 3)))); // ease-out
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [visible, end, duration]);
  return <span ref={ref}>{prefix}{value}{suffix}</span>;
};

const FOUNDER_FEATURES = [
  { icon: ShieldCheck, text: 'Accreditation verified and shown on your profile' },
  { icon: Link2, text: 'Your own link: coachdog.co.uk/yourname' },
  { icon: Users2, text: 'Open, transparent client ratings' },
  { icon: MessageSquare, text: 'Client Q&A community' },
  { icon: Briefcase, text: 'Collaboration space for coach projects' },
  { icon: Sparkles, text: 'Every future feature, included' },
  { icon: Ticket, text: 'Free ticket to Strategy, Not Resolutions, our live workshop on Wed 13 Jan 2027 (worth £19)' },
];

export const CoachDogOffer: React.FC = () => {
  // Live count of founding (lifetime) members - same query and reveal threshold as Pricing.tsx
  const [foundingCount, setFoundingCount] = useState<number | null>(null);
  useEffect(() => {
    supabase
      .from('coaches')
      .select('*', { count: 'exact', head: true })
      .eq('subscription_status', 'lifetime')
      .then(({ count }) => setFoundingCount(count ?? 0));
  }, []);
  const PROGRESS_THRESHOLD = 60;
  const showProgress = foundingCount !== null && foundingCount >= PROGRESS_THRESHOLD;

  // Sticky bottom CTA bar - appears once the visitor scrolls past the hero
  const [showStickyBar, setShowStickyBar] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowStickyBar(window.scrollY > 560);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="bg-slate-50 min-h-screen">

      {/* ── Intro / Hero - same banner treatment as the homepage ──────────── */}
      <div className="relative bg-gradient-to-br from-brand-50 via-indigo-50 to-purple-50 overflow-hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-10">
          <img src="/coachdog-website-banner.png" alt="CoachDog" className="w-full h-auto rounded-2xl shadow-lg object-cover block" />
        </div>
        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-12 lg:pb-16 text-center z-10">
          <span className="inline-flex items-center gap-2 bg-brand-50 text-brand-700 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest mb-6">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500 animate-pulse" />
            What is CoachDog
          </span>
          <h1 className="mx-auto font-bold text-slate-800 text-lg sm:text-xl md:text-2xl mb-3">
            A trusted home for <span className="text-brand-600">accredited coaches.</span>
          </h1>
          <p className="text-slate-500 text-base sm:text-lg leading-relaxed max-w-xl mx-auto mb-10">
            CoachDog makes it simple to find a genuinely qualified coach, and just as simple for
            great coaches to be found. Every profile is accreditation verified, so clients always
            know who they can trust.
          </p>

          {/* Stat strip - a little "pop" under the hero copy */}
          <div className="grid grid-cols-3 gap-4 max-w-lg mx-auto">
            <div className="bg-slate-50 rounded-xl px-3 py-4 hover:bg-brand-50 transition-colors">
              <p className="font-display font-black text-2xl sm:text-3xl text-brand-600">
                <CountUp end={SUBSCRIPTION_CONSTANTS.TRIAL_DURATION_DAYS} />
              </p>
              <p className="text-xs text-slate-500 font-semibold mt-1">Day free trial</p>
            </div>
            <div className="bg-slate-50 rounded-xl px-3 py-4 hover:bg-brand-50 transition-colors">
              <p className="font-display font-black text-2xl sm:text-3xl text-brand-600">100%</p>
              <p className="text-xs text-slate-500 font-semibold mt-1">Accredited coaches</p>
            </div>
            <div className="bg-slate-50 rounded-xl px-3 py-4 hover:bg-brand-50 transition-colors">
              <p className="font-display font-black text-2xl sm:text-3xl text-brand-600">
                £<CountUp end={SUBSCRIPTION_CONSTANTS.LIFETIME_PRICE_GBP} />
              </p>
              <p className="text-xs text-slate-500 font-semibold mt-1">Lifetime, once</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Video 1: product overview ─────────────────────────────────────── */}
      <Reveal className="bg-white pb-16 lg:pb-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-8">
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">
              See CoachDog in Action
            </h2>
          </div>
          <div className="relative rounded-2xl overflow-hidden shadow-xl hover:shadow-2xl transition-shadow duration-300" style={{ aspectRatio: '16 / 9' }}>
            <iframe
              className="absolute inset-0 w-full h-full"
              src="https://www.youtube.com/embed/sheDtAnm0BA"
              title="CoachDog overview"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              loading="lazy"
            />
          </div>
        </div>
      </Reveal>

      {/* ── Meet the founders ─────────────────────────────────────────────── */}
      <Reveal className="bg-slate-50 py-16 lg:py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <span className="text-xs font-bold uppercase tracking-widest text-brand-500 mb-3 block">Who's behind it</span>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-slate-900">Meet the founders</h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-8">
            {/* Paul - his portrait already includes his name and title */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
              <img src="/paul-founder.jpg" alt="Paul Smith, Commercial Director" className="w-full h-auto block" />
              <div className="p-6 text-center">
                <p className="text-sm text-slate-500 leading-relaxed">
                  10+ years in coaching, EMCC Senior Practitioner, and founder of Coaching Minds.
                </p>
              </div>
            </div>
            {/* Jamie - his portrait already includes his name and title */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
              <img src="/jamie-founder.jpg" alt="Jamie Fletcher, Technical Director" className="w-full h-auto block" />
              <div className="p-6 text-center">
                <p className="text-sm text-slate-500 leading-relaxed">
                  10+ years in technology at some of the largest financial institutions.
                </p>
              </div>
            </div>
          </div>
        </div>
      </Reveal>

      {/* ── What we offer ─────────────────────────────────────────────────── */}
      <Reveal className="bg-white pt-16 lg:pt-20 pb-6 lg:pb-8">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <span className="text-xs font-bold uppercase tracking-widest text-brand-500 mb-3 block">What we offer</span>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-slate-900">Everything a Founding member gets</h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            {FOUNDER_FEATURES.map(({ icon: Icon, text }) => (
              <div
                key={text}
                className="group flex items-center gap-4 bg-slate-50 rounded-xl px-5 py-4 hover:bg-brand-50 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300"
              >
                <div className="h-10 w-10 flex items-center justify-center rounded-lg bg-brand-50 text-brand-600 flex-shrink-0 group-hover:bg-brand-600 group-hover:text-white group-hover:scale-110 transition-all duration-300">
                  <Icon className="h-4 w-4" />
                </div>
                <span className="text-slate-700 font-medium text-sm">{text}</span>
              </div>
            ))}
          </div>
        </div>
      </Reveal>

      {/* ── Video ──────────────────────────────────────────────────────────── */}
      <Reveal className="bg-white pt-6 lg:pt-8 pb-16 lg:pb-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="rounded-2xl overflow-hidden shadow-lg aspect-video">
            <iframe
              className="w-full h-full"
              src="https://www.youtube.com/embed/Si_dtFi8d6A"
              title="CoachDog"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              loading="lazy"
            />
          </div>
        </div>
      </Reveal>

      {/* ── What coaches are saying - live, dynamic review carousel ──────── */}
      {/* ProductReviewWidget renders its own heading ("What coaches say about
          CoachDog"), so no extra heading is added here to avoid duplicating it. */}
      <Reveal className="bg-slate-50 pt-6 lg:pt-8 pb-6 lg:pb-8">
        <ProductReviewWidget />
      </Reveal>

      {/* ── Pricing ────────────────────────────────────────────────────────── */}
      <Reveal className="bg-slate-50 pt-6 lg:pt-8 pb-16 lg:pb-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-12">
            <span className="text-xs font-bold uppercase tracking-widest text-brand-500 mb-3 block">Pricing</span>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-slate-900">Start free, or lock in founding pricing</h2>
          </div>

          <div className="grid md:grid-cols-2 gap-8 items-start">

            {/* Free trial card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 flex flex-col hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
              <h3 className="font-display font-bold text-xl text-slate-900 mb-2">Free Trial</h3>
              <p className="text-4xl font-display font-black text-slate-900 mb-1">£0</p>
              <p className="text-sm text-slate-500 mb-6">
                {SUBSCRIPTION_CONSTANTS.TRIAL_DURATION_DAYS} days, full access, no card required
              </p>
              <p className="text-sm text-slate-600 mb-8 flex-1">
                Set up your profile, get verified, and see what CoachDog can do for your practice
                before paying anything.
              </p>
              <Link
                to="/coach-signup"
                className="w-full text-center bg-slate-900 text-white py-3.5 rounded-xl font-bold hover:bg-slate-800 transition-colors"
              >
                Start your free trial
              </Link>
            </div>

            {/* Lifetime founding offer card */}
            <div className="bg-[#111c32] rounded-2xl shadow-xl p-8 flex flex-col relative overflow-hidden hover:shadow-2xl hover:-translate-y-1 transition-all duration-300">
              <div className="absolute inset-0 opacity-10 pointer-events-none">
                <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-yellow-300 blur-3xl" />
                <div className="absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-blue-400 blur-3xl" />
              </div>
              <div className="relative z-10 flex flex-col flex-1">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Infinity className="h-5 w-5 text-yellow-400" />
                    <h3 className="font-display font-bold text-xl text-white">Lifetime Membership</h3>
                  </div>
                  <span className="bg-yellow-400 text-[#111c32] text-xs font-bold px-3 py-1 rounded-full">Founding offer</span>
                </div>
                <p className="text-4xl font-display font-black text-white mb-1">
                  £{SUBSCRIPTION_CONSTANTS.LIFETIME_PRICE_GBP}
                  <span className="text-base font-bold text-blue-200 ml-2">once, for life</span>
                </p>
                <div className="inline-flex items-center bg-white/10 text-yellow-300 px-3 py-1 rounded-full text-xs font-bold mb-6 w-fit">
                  Closes at 100 coaches or 31 Dec 2026
                </div>

                {showProgress && (
                  <div className="mb-6">
                    <div className="flex justify-between text-xs font-semibold text-blue-200 mb-2">
                      <span>{foundingCount} of 100 places taken</span>
                      <span className="text-yellow-300">{100 - foundingCount!} remaining</span>
                    </div>
                    <div className="w-full bg-white/10 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="h-2.5 rounded-full bg-gradient-to-r from-yellow-400 to-yellow-300 transition-all duration-700"
                        style={{ width: `${(foundingCount! / 100) * 100}%` }}
                      />
                    </div>
                  </div>
                )}

                <p className="text-sm text-blue-300/80 mb-8 flex-1">
                  No renewals, no annual fees. Full access to every feature, including everything we build in future.
                </p>

                <Link
                  to="/checkout/lifetime"
                  className="w-full flex items-center justify-center gap-2 bg-yellow-400 text-[#111c32] py-3.5 rounded-xl font-bold hover:bg-yellow-300 hover:scale-[1.02] transition-all duration-200"
                >
                  Claim your founding place <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

          </div>
        </div>
      </Reveal>

      {/* ── Final CTA ──────────────────────────────────────────────────────── */}
      <Reveal className="bg-slate-900 py-16 lg:py-20 pb-28 lg:pb-20">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-white mb-4">
            Ready to get started?
          </h2>
          <p className="text-slate-300 mb-8 leading-relaxed">
            Try CoachDog free for {SUBSCRIPTION_CONSTANTS.TRIAL_DURATION_DAYS} days, or lock in founding
            pricing now before it closes for good.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center max-w-md mx-auto">
            <Link
              to="/coach-signup"
              className="flex-1 flex items-center justify-center gap-2 bg-white text-slate-900 py-3.5 rounded-xl font-bold hover:bg-slate-100 hover:scale-[1.02] transition-all duration-200"
            >
              Start free trial
            </Link>
            <Link
              to="/checkout/lifetime"
              className="flex-1 flex items-center justify-center gap-2 bg-yellow-400 text-[#111c32] py-3.5 rounded-xl font-bold hover:bg-yellow-300 hover:scale-[1.02] transition-all duration-200"
            >
              <CheckCircle className="h-4 w-4" /> Get lifetime access
            </Link>
          </div>
        </div>
      </Reveal>

      {/* ── Sticky bottom CTA bar - appears once past the hero ────────────── */}
      <div
        className={`fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] transition-transform duration-300 ${
          showStickyBar ? 'translate-y-0' : 'translate-y-full'
        }`}
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <p className="hidden sm:block text-sm font-semibold text-slate-700">
            Free {SUBSCRIPTION_CONSTANTS.TRIAL_DURATION_DAYS}-day trial, or £{SUBSCRIPTION_CONSTANTS.LIFETIME_PRICE_GBP} for life.
          </p>
          <div className="flex gap-3 w-full sm:w-auto">
            <Link
              to="/coach-signup"
              className="flex-1 sm:flex-none text-center bg-slate-100 text-slate-900 px-4 py-2.5 rounded-lg font-bold text-sm hover:bg-slate-200 transition-colors"
            >
              Free trial
            </Link>
            <Link
              to="/checkout/lifetime"
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-yellow-400 text-[#111c32] px-4 py-2.5 rounded-lg font-bold text-sm hover:bg-yellow-300 transition-colors"
            >
              Claim offer <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

    </div>
  );
};
