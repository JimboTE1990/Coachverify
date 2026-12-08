import React, { useState, useEffect } from 'react';
import { adminGetAllCoaches, toggleFlagReview, adminGetProductReviews, adminActionProductReview, adminGetEventRegistrations, EventRegistrationRow, adminGetHealthCheckLeads, HealthCheckLeadRow, adminGetPrepaymentCredits, PrepaymentCreditRow } from '../services/supabaseService';
import { Coach, ProductReview } from '../types';
import { Lock, FileText, Flag, Star, MessageSquare, ChevronLeft, ChevronRight, Download, Copy, Check, BookOpen, Users, XCircle, CalendarDays, HeartPulse, Banknote } from 'lucide-react';
import { supabase } from '../lib/supabase';

// Friendly display names for event campaign IDs - falls back to the raw
// campaign_id for anything not listed here, so new campaigns never break.
const EVENT_CAMPAIGN_NAMES: Record<string, string> = {
  'strategy-not-resolutions-jan-2027': 'Strategy, Not Resolutions (13 Jan 2027)',
};
const getCampaignDisplayName = (campaignId: string): string => EVENT_CAMPAIGN_NAMES[campaignId] ?? campaignId;

interface ContentSubmission {
  id: string;
  coach_name: string;
  content_type: 'article' | 'video' | 'resource';
  title: string;
  description: string;
  body?: string;
  url?: string;
  tag: string;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  created_at: string;
}

const COACHES_PER_PAGE = 10;
const REVIEWS_PER_PAGE = 6;

export const AdminDashboard: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [coachPage, setCoachPage] = useState(1);
  const [activeTab, setActiveTab] = useState<'reviews' | 'coaches' | 'content' | 'leads' | 'expired' | 'campaigns' | 'healthCheck' | 'prepayments'>('reviews');
  const [communityLeads, setCommunityLeads] = useState<{ id: string; display_name: string; email: string | null; marketing_opt_in: boolean; created_at: string }[]>([]);
  const [eventRegistrations, setEventRegistrations] = useState<EventRegistrationRow[]>([]);
  const [campaignFilter, setCampaignFilter] = useState<string>('all');
  const [healthCheckFilter, setHealthCheckFilter] = useState<'all' | 'new' | 'existing'>('all');
  const [healthCheckLeads, setHealthCheckLeads] = useState<HealthCheckLeadRow[]>([]);
  const [prepaymentCredits, setPrepaymentCredits] = useState<PrepaymentCreditRow[]>([]);
  const [contentSubmissions, setContentSubmissions] = useState<ContentSubmission[]>([]);
  const [contentFilter, setContentFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [pendingProductReviews, setPendingProductReviews] = useState<ProductReview[]>([]);
  const [approvedProductReviews, setApprovedProductReviews] = useState<ProductReview[]>([]);
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [reviewPage, setReviewPage] = useState(1);
  const [copySuccess, setCopySuccess] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    action: 'approve' | 'delete';
    reviewId: string;
    reviewerName: string;
  } | null>(null);

  useEffect(() => {
    if (isAuthenticated) {
      const adminPassword = (import.meta as any).env?.VITE_ADMIN_PASSWORD;
      const loadData = async () => {
        const [coachData, approvedData, pendingData, contentData, leadsData, eventRegsData, healthCheckData, prepaymentData] = await Promise.all([
          adminGetAllCoaches(),
          adminGetProductReviews('approved', adminPassword),
          adminGetProductReviews('pending', adminPassword),
          supabase.from('coach_content_submissions').select('*').order('created_at', { ascending: false }),
          supabase.from('community_users').select('id, display_name, email, marketing_opt_in, created_at').order('created_at', { ascending: false }),
          adminGetEventRegistrations(adminPassword),
          adminGetHealthCheckLeads(adminPassword),
          adminGetPrepaymentCredits(adminPassword),
        ]);
        setCoaches(coachData);
        setApprovedProductReviews(approvedData);
        setPendingProductReviews(pendingData);
        if (contentData.data) setContentSubmissions(contentData.data as ContentSubmission[]);
        if (leadsData.data) setCommunityLeads(leadsData.data as typeof communityLeads);
        setEventRegistrations(eventRegsData);
        setHealthCheckLeads(healthCheckData);
        setPrepaymentCredits(prepaymentData);
      };
      loadData();
    }
  }, [isAuthenticated]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const adminPassword = (import.meta as any).env?.VITE_ADMIN_PASSWORD;
    if (adminPassword && password === adminPassword) {
      setIsAuthenticated(true);
    } else {
      alert('Invalid password');
    }
  };

  const handleProductReviewAction = async (action: 'approve' | 'delete', reviewId: string) => {
    const adminPassword = (import.meta as any).env?.VITE_ADMIN_PASSWORD;
    const success = await adminActionProductReview(action, reviewId, adminPassword);
    if (!success) { alert('Action failed - please try again.'); return; }

    if (action === 'approve') {
      const review = pendingProductReviews.find(r => r.id === reviewId);
      if (review) {
        setPendingProductReviews(prev => prev.filter(r => r.id !== reviewId));
        setApprovedProductReviews(prev => [review, ...prev]);
      }
    } else {
      setPendingProductReviews(prev => prev.filter(r => r.id !== reviewId));
      setApprovedProductReviews(prev => prev.filter(r => r.id !== reviewId));
    }
  };

  const handleContentAction = async (id: string, action: 'approved' | 'rejected', reason?: string) => {
    const update: Partial<ContentSubmission> & { reviewed_at: string } = {
      status: action,
      reviewed_at: new Date().toISOString(),
      rejection_reason: reason || null,
    };
    const { error } = await supabase.from('coach_content_submissions').update(update).eq('id', id);
    if (error) { alert('Update failed - please try again.'); return; }
    setContentSubmissions(prev => prev.map(s => s.id === id ? { ...s, ...update } : s));
    setRejectingId(null);
    setRejectionReason('');
  };

  const handleFlag = async (coachId: string, reviewId: string) => {
    await toggleFlagReview(coachId, reviewId);
    const updated = await adminGetAllCoaches();
    setCoaches(updated);
  };

  const getStatusLabel = (coach: Coach): string => {
    if (coach.subscriptionStatus === 'lifetime') return 'Lifetime';
    if (coach.subscriptionStatus === 'active') return `Active (${coach.billingCycle || 'paid'})`;
    if (coach.subscriptionStatus === 'trial') return 'Free Trial';
    if (coach.subscriptionStatus === 'expired') return 'Expired';
    return 'Onboarding';
  };

  const formatDateJoined = (createdAt?: string): string =>
    createdAt ? new Date(createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ' - ';

  const handleExportCSV = () => {
    const rows = [['Name', 'Email', 'Membership Status', 'Date Joined']];
    filteredCoaches.forEach(c => rows.push([c.name, c.email, getStatusLabel(c), formatDateJoined(c.createdAt)]));
    const csv = rows.map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coachdog-users-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyToClipboard = async () => {
    const lines = ['Name\tEmail\tMembership Status\tDate Joined'];
    filteredCoaches.forEach(c => lines.push(`${c.name}\t${c.email}\t${getStatusLabel(c)}\t${formatDateJoined(c.createdAt)}`));
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  // Derived - coaches
  const filteredCoaches = coaches.filter(c => {
    if (!filterStatus) return true;
    if (filterStatus === 'other') return !['lifetime', 'active', 'trial'].includes(c.subscriptionStatus);
    return c.subscriptionStatus === filterStatus;
  });
  const totalCoachPages = Math.max(1, Math.ceil(filteredCoaches.length / COACHES_PER_PAGE));
  const pagedCoaches = filteredCoaches.slice((coachPage - 1) * COACHES_PER_PAGE, coachPage * COACHES_PER_PAGE);

  // Derived - approved reviews
  const filteredApproved = starFilter ? approvedProductReviews.filter(r => r.rating === starFilter) : approvedProductReviews;
  const totalReviewPages = Math.max(1, Math.ceil(filteredApproved.length / REVIEWS_PER_PAGE));
  const pagedApproved = filteredApproved.slice((reviewPage - 1) * REVIEWS_PER_PAGE, reviewPage * REVIEWS_PER_PAGE);

  const SubBadge = ({ coach }: { coach: Coach }) => {
    if (coach.subscriptionStatus === 'lifetime') return <span className="text-xs px-2 py-1 rounded-full bg-purple-100 text-purple-700 font-semibold">Lifetime</span>;
    if (coach.subscriptionStatus === 'active') return <span className="text-xs px-2 py-1 rounded-full bg-blue-100 text-blue-700 font-semibold capitalize">{coach.billingCycle}</span>;
    if (coach.subscriptionStatus === 'trial') return (
      <span className="text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-semibold">
        Trial{coach.trialEndsAt ? ` · ends ${new Date(coach.trialEndsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}
      </span>
    );
    if (coach.subscriptionStatus === 'expired') return <span className="text-xs px-2 py-1 rounded-full bg-red-100 text-red-600 font-semibold">Expired</span>;
    return <span className="text-xs px-2 py-1 rounded-full bg-slate-100 text-slate-500 font-semibold">Onboarding</span>;
  };

  const Paginator = ({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) => (
    <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-100">
      <p className="text-xs text-slate-400">Page {page} of {total}</p>
      <div className="flex gap-2">
        <button
          onClick={() => onChange(page - 1)}
          disabled={page === 1}
          className="h-8 w-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft size={14} />
        </button>
        <button
          onClick={() => onChange(page + 1)}
          disabled={page === total}
          className="h-8 w-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );

  if (!isAuthenticated) {
    return (
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-white rounded-xl shadow-lg p-8">
          <div className="text-center mb-6">
            <div className="bg-slate-100 rounded-full h-16 w-16 flex items-center justify-center mx-auto mb-4">
              <Lock className="h-8 w-8 text-slate-500" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900">Admin Access</h2>
            <p className="text-slate-500">Please verify your credentials.</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="password"
              placeholder="Password"
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="submit" className="w-full bg-slate-900 text-white py-2 rounded-lg hover:bg-slate-800 transition-colors">
              Enter Dashboard
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold text-slate-900">Admin Dashboard</h1>
        <button onClick={() => setIsAuthenticated(false)} className="text-sm text-red-600 hover:underline">Logout</button>
      </div>

      {/* Tab selector */}
      <div className="flex gap-2 mb-8">
        <button
          onClick={() => setActiveTab('reviews')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'reviews'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600'
          }`}
        >
          <MessageSquare size={15} />
          Reviews
          {pendingProductReviews.length > 0 && (
            <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'reviews' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-700'}`}>
              {pendingProductReviews.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('coaches')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'coaches'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600'
          }`}
        >
          <FileText size={15} />
          Coaches
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'coaches' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
            {coaches.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('content')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'content'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600'
          }`}
        >
          <BookOpen size={15} />
          Content
          {contentSubmissions.filter(s => s.status === 'pending').length > 0 && (
            <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'content' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-700'}`}>
              {contentSubmissions.filter(s => s.status === 'pending').length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('leads')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'leads'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600'
          }`}
        >
          <Users size={15} />
          Leads
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'leads' ? 'bg-white/20 text-white' : 'bg-teal-100 text-teal-700'}`}>
            {communityLeads.filter(l => l.marketing_opt_in).length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('expired')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'expired'
              ? 'bg-red-600 text-white shadow-md shadow-red-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-red-300 hover:text-red-600'
          }`}
        >
          <XCircle size={15} />
          Expired Trials
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'expired' ? 'bg-white/20 text-white' : 'bg-red-100 text-red-600'}`}>
            {coaches.filter(c => c.subscriptionStatus === 'expired').length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('campaigns')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'campaigns'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600'
          }`}
        >
          <CalendarDays size={15} />
          Campaigns
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'campaigns' ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-600'}`}>
            {eventRegistrations.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('healthCheck')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'healthCheck'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-600'
          }`}
        >
          <HeartPulse size={15} />
          Health Check
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'healthCheck' ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-600'}`}>
            {healthCheckLeads.filter(l => l.marketing_opt_in).length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('prepayments')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${
            activeTab === 'prepayments'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-200'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-emerald-300 hover:text-emerald-600'
          }`}
        >
          <Banknote size={15} />
          Prepayments
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === 'prepayments' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-600'}`}>
            {prepaymentCredits.filter(c => !c.redeemed).length}
          </span>
        </button>
      </div>

      {/* ── REVIEWS TAB ── */}
      {activeTab === 'reviews' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">

          {/* Pending queue */}
          <div className="mb-10">
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-4 flex items-center gap-2">
              Pending approval
              {pendingProductReviews.length > 0 && (
                <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5 rounded-full">
                  {pendingProductReviews.length}
                </span>
              )}
            </h3>

            {pendingProductReviews.length === 0 ? (
              <p className="text-slate-400 text-sm py-2">Queue clear - nothing to review.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pendingProductReviews.map((review) => (
                  <div key={review.id} className="bg-amber-50 rounded-xl border border-amber-200 p-4 flex flex-col gap-3">
                    <div className="flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star key={star} size={14} className={star <= review.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200 fill-slate-200'} />
                      ))}
                    </div>
                    <p className="text-slate-700 text-sm leading-relaxed flex-1">"{review.text}"</p>
                    <div className="border-t border-amber-100 pt-2">
                      <p className="text-sm font-semibold text-slate-900">{review.reviewerName}</p>
                      {!!review.reviewerTitle && <p className="text-xs text-slate-500">{review.reviewerTitle}</p>}
                      <p className="text-xs text-slate-400 mt-0.5">{review.date}</p>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => setPendingConfirm({ action: 'approve', reviewId: review.id, reviewerName: review.reviewerName })}
                        className="flex-1 bg-green-600 hover:bg-green-700 text-white font-semibold text-sm py-2 rounded-lg transition-colors"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => setPendingConfirm({ action: 'delete', reviewId: review.id, reviewerName: review.reviewerName })}
                        className="flex-1 bg-red-50 hover:bg-red-100 text-red-600 font-semibold text-sm py-2 rounded-lg transition-colors"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live reviews */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">
                Live reviews
                <span className="ml-2 text-slate-400 font-normal normal-case">({filteredApproved.length})</span>
              </h3>
              {/* Star filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-400 mr-1">Filter:</span>
                <button
                  onClick={() => { setStarFilter(null); setReviewPage(1); }}
                  className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-colors ${!starFilter ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                >
                  All
                </button>
                {[5, 4, 3, 2, 1].map(s => (
                  <button
                    key={s}
                    onClick={() => { setStarFilter(starFilter === s ? null : s); setReviewPage(1); }}
                    className={`flex items-center gap-0.5 text-xs px-2.5 py-1 rounded-lg font-medium transition-colors ${starFilter === s ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                  >
                    {s}<Star size={10} className="fill-current" />
                  </button>
                ))}
              </div>
            </div>

            {filteredApproved.length === 0 ? (
              <p className="text-slate-400 text-sm">No approved reviews{starFilter ? ` with ${starFilter} stars` : ''} yet.</p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {pagedApproved.map((review) => (
                    <div key={review.id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-3">
                      <div className="flex gap-0.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star key={star} size={14} className={star <= review.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200 fill-slate-200'} />
                        ))}
                      </div>
                      <p className="text-slate-700 text-sm leading-relaxed flex-1">"{review.text}"</p>
                      <div className="border-t border-slate-100 pt-2">
                        <p className="text-sm font-semibold text-slate-900">{review.reviewerName}</p>
                        {!!review.reviewerTitle && <p className="text-xs text-slate-500">{review.reviewerTitle}</p>}
                        <p className="text-xs text-slate-400 mt-0.5">{review.date}</p>
                      </div>
                      <button
                        onClick={() => setPendingConfirm({ action: 'delete', reviewId: review.id, reviewerName: review.reviewerName })}
                        className="bg-red-50 hover:bg-red-100 text-red-600 font-semibold text-sm py-2 rounded-lg transition-colors"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
                {totalReviewPages > 1 && (
                  <Paginator page={reviewPage} total={totalReviewPages} onChange={(p) => setReviewPage(p)} />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ── COACHES TAB ── */}
      {activeTab === 'coaches' && (
        <>
          {/* Subscription summary tiles */}
          {coaches.length > 0 && (() => {
            const lifetime = coaches.filter(c => c.subscriptionStatus === 'lifetime').length;
            const active = coaches.filter(c => c.subscriptionStatus === 'active').length;
            const trial = coaches.filter(c => c.subscriptionStatus === 'trial').length;
            const other = coaches.filter(c => !['lifetime', 'active', 'trial'].includes(c.subscriptionStatus)).length;
            return (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
                {([
                  { key: 'lifetime', count: lifetime, label: 'Lifetime', color: 'purple' },
                  { key: 'active', count: active, label: 'Active (Monthly / Annual)', color: 'blue' },
                  { key: 'trial', count: trial, label: 'Free Trial', color: 'amber' },
                  { key: 'other', count: other, label: 'Expired / Onboarding', color: 'slate' },
                ] as { key: string; count: number; label: string; color: string }[]).map(({ key, count, label, color }) => (
                  <button
                    key={key}
                    onClick={() => { setFilterStatus(filterStatus === key ? null : key); setCoachPage(1); }}
                    className={`rounded-xl p-4 text-center border transition-all hover:shadow-md
                      ${color === 'purple' ? 'bg-purple-50 border-purple-100' : ''}
                      ${color === 'blue' ? 'bg-blue-50 border-blue-100' : ''}
                      ${color === 'amber' ? 'bg-amber-50 border-amber-100' : ''}
                      ${color === 'slate' ? 'bg-slate-50 border-slate-200' : ''}
                      ${filterStatus === key ? `ring-2 ring-offset-1 ${color === 'purple' ? 'ring-purple-400' : color === 'blue' ? 'ring-blue-400' : color === 'amber' ? 'ring-amber-400' : 'ring-slate-400'}` : ''}
                    `}
                  >
                    <p className={`text-2xl font-bold ${color === 'purple' ? 'text-purple-700' : color === 'blue' ? 'text-blue-700' : color === 'amber' ? 'text-amber-700' : 'text-slate-500'}`}>{count}</p>
                    <p className={`text-xs font-semibold mt-1 ${color === 'purple' ? 'text-purple-500' : color === 'blue' ? 'text-blue-500' : color === 'amber' ? 'text-amber-500' : 'text-slate-400'}`}>{label}</p>
                    {filterStatus === key && <p className={`text-xs mt-0.5 ${color === 'purple' ? 'text-purple-400' : color === 'blue' ? 'text-blue-400' : color === 'amber' ? 'text-amber-400' : 'text-slate-400'}`}>Filtering ✕</p>}
                  </button>
                ))}
              </div>
            );
          })()}

          {/* User export panel */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mb-8">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">
                User List Export
                <span className="ml-2 text-slate-400 font-normal">({filteredCoaches.length} {filterStatus ? 'filtered' : 'total'})</span>
              </h2>
              <div className="flex gap-2">
                <button
                  onClick={handleCopyToClipboard}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  {copySuccess ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copySuccess ? 'Copied!' : 'Copy'}
                </button>
                <button
                  onClick={handleExportCSV}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-700 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Name</th>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Email</th>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Date Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCoaches.map(coach => (
                    <tr key={coach.id} className="border-b border-slate-50 hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-slate-900 font-medium">{coach.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">{coach.email}</td>
                      <td className="px-4 py-2.5"><SubBadge coach={coach} /></td>
                      <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">{formatDateJoined(coach.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Coach list */}
            <div className="lg:col-span-2">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-slate-400" /> Coaches
                    <span className="text-slate-400 font-normal">({filteredCoaches.length})</span>
                  </h2>
                  {filterStatus && (
                    <button onClick={() => setFilterStatus(null)} className="text-xs text-indigo-600 hover:underline">Clear filter</button>
                  )}
                </div>
                {pagedCoaches.map(coach => (
                  <div key={coach.id} className="px-4 py-3 border-b border-slate-100 last:border-0 flex items-center justify-between hover:bg-slate-50">
                    <div className="flex items-center gap-3">
                      <img src={coach.photoUrl} alt="" className="h-9 w-9 rounded-full object-cover flex-shrink-0" />
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">{coach.name}</p>
                        <p className="text-xs text-slate-400">{coach.specialties.slice(0, 2).join(', ')}</p>
                      </div>
                    </div>
                    <SubBadge coach={coach} />
                  </div>
                ))}
                {totalCoachPages > 1 && (
                  <div className="px-4 pb-3">
                    <Paginator page={coachPage} total={totalCoachPages} onChange={(p) => setCoachPage(p)} />
                  </div>
                )}
              </div>
            </div>

            {/* Review Flags */}
            <div className="space-y-6">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100">
                  <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Flag className="h-4 w-4 text-yellow-500" /> Review Flags
                  </h2>
                </div>
                <div className="p-4 space-y-3">
                  {coaches.flatMap(c => c.reviews.map(r => ({...r, coachName: c.name, coachId: c.id}))).filter(r => r.isFlagged).length === 0 && (
                    <p className="text-slate-400 text-sm text-center py-4">No flagged reviews.</p>
                  )}
                  {coaches.flatMap(c => c.reviews.map(r => ({...r, coachName: c.name, coachId: c.id})))
                    .filter(r => r.isFlagged)
                    .map(review => (
                      <div key={review.id} className="bg-red-50 p-3 rounded-lg border border-red-100">
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-bold text-red-800">Flagged: Fake/Abusive</span>
                          <button onClick={() => handleFlag(review.coachId, review.id)} className="text-xs text-slate-500 hover:text-slate-800 underline">Dismiss</button>
                        </div>
                        <p className="text-sm text-slate-800 italic">"{review.text}"</p>
                        <p className="text-xs text-slate-500 mt-2"> - for {review.coachName}</p>
                      </div>
                    ))
                  }
                </div>
              </div>

            </div>
          </div>
        </>
      )}

      {/* Confirm modal */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <h3 className="text-base font-bold text-slate-900 mb-1">
              {pendingConfirm.action === 'delete' ? 'Delete review?' : 'Approve review?'}
            </h3>
            <p className="text-sm text-slate-500 mb-6">
              {pendingConfirm.action === 'delete'
                ? <>This will permanently delete <span className="font-semibold text-slate-700">{pendingConfirm.reviewerName}</span>'s review. This cannot be undone.</>
                : <>This will make <span className="font-semibold text-slate-700">{pendingConfirm.reviewerName}</span>'s review publicly visible.</>
              }
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setPendingConfirm(null)}
                className="flex-1 border border-slate-200 text-slate-600 font-semibold text-sm py-2.5 rounded-xl hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  handleProductReviewAction(pendingConfirm.action, pendingConfirm.reviewId);
                  setPendingConfirm(null);
                }}
                className={`flex-1 font-semibold text-sm py-2.5 rounded-xl transition-colors ${
                  pendingConfirm.action === 'delete'
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-green-600 hover:bg-green-700 text-white'
                }`}
              >
                {pendingConfirm.action === 'delete' ? 'Yes, delete' : 'Yes, approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CONTENT REVIEW TAB ── */}
      {activeTab === 'content' && (
        <div className="space-y-6">
          {/* Filter */}
          <div className="flex gap-2">
            {(['pending', 'approved', 'rejected'] as const).map(f => (
              <button
                key={f}
                onClick={() => setContentFilter(f)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all capitalize ${
                  contentFilter === f
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300'
                }`}
              >
                {f}
                <span className="ml-1.5 text-xs opacity-70">
                  ({contentSubmissions.filter(s => s.status === f).length})
                </span>
              </button>
            ))}
          </div>

          {/* Submissions */}
          {contentSubmissions.filter(s => s.status === contentFilter).length === 0 ? (
            <p className="text-slate-400 text-sm py-4">No {contentFilter} submissions.</p>
          ) : (
            <div className="space-y-4">
              {contentSubmissions.filter(s => s.status === contentFilter).map(sub => (
                <div key={sub.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                  <div className="flex items-start justify-between gap-4 flex-wrap mb-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {sub.content_type}
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                          {sub.tag}
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-900 text-base">{sub.title}</h3>
                      <p className="text-sm text-slate-500 mt-0.5">by {sub.coach_name}</p>
                    </div>
                    <span className="text-xs text-slate-400">{new Date(sub.created_at).toLocaleDateString('en-GB')}</span>
                  </div>

                  {sub.description && (
                    <p className="text-sm text-slate-600 mb-3 leading-relaxed">{sub.description}</p>
                  )}
                  {sub.body && (
                    <div className="bg-slate-50 rounded-xl p-4 mb-3 text-sm text-slate-700 leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap">
                      {sub.body}
                    </div>
                  )}
                  {sub.url && (
                    <a href={sub.url} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm text-indigo-600 underline mb-3">
                      {sub.url}
                    </a>
                  )}

                  {sub.status === 'rejected' && sub.rejection_reason && (
                    <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 mb-3">
                      <span className="font-semibold">Rejection reason: </span>{sub.rejection_reason}
                    </div>
                  )}

                  {/* Actions */}
                  {sub.status === 'pending' && (
                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                      <button
                        onClick={() => handleContentAction(sub.id, 'approved')}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold py-2 rounded-xl transition-colors"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => setRejectingId(sub.id)}
                        className="flex-1 bg-red-50 hover:bg-red-100 text-red-700 text-sm font-semibold py-2 rounded-xl transition-colors border border-red-200"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {/* Reject reason form */}
                  {rejectingId === sub.id && (
                    <div className="mt-3 space-y-2">
                      <textarea
                        rows={2}
                        value={rejectionReason}
                        onChange={e => setRejectionReason(e.target.value)}
                        placeholder="Reason for rejection (shown to the coach)..."
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-300 resize-none"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleContentAction(sub.id, 'rejected', rejectionReason)}
                          disabled={!rejectionReason.trim()}
                          className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-xl transition-colors"
                        >
                          Confirm Rejection
                        </button>
                        <button
                          onClick={() => { setRejectingId(null); setRejectionReason(''); }}
                          className="px-4 text-sm text-slate-500 hover:text-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {sub.status === 'approved' && (
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-emerald-600">✓ Approved - live in community</span>
                      <button
                        onClick={() => handleContentAction(sub.id, 'rejected', 'Removed from community hub.')}
                        className="text-xs text-slate-400 hover:text-red-500 transition-colors"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── LEADS TAB ── */}
      {activeTab === 'leads' && (() => {
        const optedIn = communityLeads.filter(l => l.marketing_opt_in && l.email);
        const allSubmitters = communityLeads.filter(l => l.email);

        const downloadCsv = (rows: typeof optedIn, filename: string) => {
          const header = 'Name,Email,Joined';
          const body = rows.map(r =>
            `"${(r.display_name ?? '').replace(/"/g, '""')}","${(r.email ?? '').replace(/"/g, '""')}","${new Date(r.created_at).toLocaleDateString('en-GB')}"`
          ).join('\n');
          const blob = new Blob([header + '\n' + body], { type: 'text/csv' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = filename; a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="space-y-6">
            {/* Opted-in list */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Marketing opt-ins</h3>
                  <p className="text-sm text-slate-500 mt-0.5">Community members who opted in to coaching tips &amp; updates</p>
                </div>
                <button
                  onClick={() => downloadCsv(optedIn, 'coachdog_leads.csv')}
                  disabled={optedIn.length === 0}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download size={14} /> Export CSV
                </button>
              </div>

              {optedIn.length === 0 ? (
                <p className="text-slate-400 text-sm py-4">No opted-in leads yet - they'll appear here once community members tick the marketing checkbox.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Name</th>
                        <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Email</th>
                        <th className="text-left py-2 font-semibold text-slate-500 text-xs uppercase tracking-wide">Joined</th>
                      </tr>
                    </thead>
                    <tbody>
                      {optedIn.map(lead => (
                        <tr key={lead.id} className="border-b border-slate-50 hover:bg-slate-50">
                          <td className="py-2.5 pr-4 font-medium text-slate-800">{lead.display_name}</td>
                          <td className="py-2.5 pr-4 text-slate-600">{lead.email}</td>
                          <td className="py-2.5 text-slate-400 whitespace-nowrap">{new Date(lead.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* All submitters (non-opted-in) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-slate-900 text-base">All community submitters</h3>
                  <p className="text-sm text-slate-500 mt-0.5">Everyone who submitted a question - for internal context only, not for outbound marketing</p>
                </div>
                <button
                  onClick={() => downloadCsv(allSubmitters, 'coachdog_community_all.csv')}
                  disabled={allSubmitters.length === 0}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download size={14} /> Export CSV
                </button>
              </div>

              {allSubmitters.length === 0 ? (
                <p className="text-slate-400 text-sm py-4">No community question submitters yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Name</th>
                        <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Email</th>
                        <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Opt-in</th>
                        <th className="text-left py-2 font-semibold text-slate-500 text-xs uppercase tracking-wide">Joined</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allSubmitters.map(lead => (
                        <tr key={lead.id} className="border-b border-slate-50 hover:bg-slate-50">
                          <td className="py-2.5 pr-4 font-medium text-slate-800">{lead.display_name}</td>
                          <td className="py-2.5 pr-4 text-slate-600">{lead.email}</td>
                          <td className="py-2.5 pr-4">
                            {lead.marketing_opt_in
                              ? <span className="text-xs font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">✓ Yes</span>
                              : <span className="text-xs text-slate-400">No</span>
                            }
                          </td>
                          <td className="py-2.5 text-slate-400 whitespace-nowrap">{new Date(lead.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── EXPIRED TRIALS TAB ── */}
      {activeTab === 'expired' && (() => {
        const expiredCoaches = coaches.filter(c => c.subscriptionStatus === 'expired');
        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center gap-3 mb-6">
              <XCircle className="h-5 w-5 text-red-400" />
              <h2 className="text-lg font-display font-bold text-slate-900">Expired Trials</h2>
              <span className="text-sm text-slate-400">{expiredCoaches.length} coach{expiredCoaches.length !== 1 ? 'es' : ''}</span>
            </div>
            <p className="text-sm text-slate-500 mb-6">
              These accounts had their trial expire or were manually ended. Do not send renewal emails to coaches on this list without first reviewing their status.
            </p>
            {expiredCoaches.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">No expired trials.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Name</th>
                      <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Email</th>
                      <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Accreditation</th>
                      <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Visible in Directory</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expiredCoaches.map(coach => {
                      const isHidden = !['trial', 'active', 'lifetime'].includes(coach.subscriptionStatus ?? '');
                      return (
                        <tr key={coach.id} className="border-b border-slate-50 hover:bg-slate-50">
                          <td className="py-3 px-4 font-medium text-slate-900">{coach.name}</td>
                          <td className="py-3 px-4 text-slate-600">{coach.email}</td>
                          <td className="py-3 px-4 text-slate-600">
                            {coach.accreditationBody
                              ? `${coach.accreditationBody}${coach.accreditationLevel ? ` - ${coach.accreditationLevel}` : ''}`
                              : <span className="text-slate-400 italic">Not set</span>}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${isHidden ? 'bg-slate-100 text-slate-500' : 'bg-green-100 text-green-700'}`}>
                              {isHidden ? 'Hidden' : 'Visible'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}
      {/* ── CAMPAIGNS TAB ── */}
      {activeTab === 'campaigns' && (() => {
        const campaignIds = ['all', ...Array.from(new Set(eventRegistrations.map(r => r.campaign_id)))];
        const filtered = campaignFilter === 'all' ? eventRegistrations : eventRegistrations.filter(r => r.campaign_id === campaignFilter);

        const downloadCsv = () => {
          const header = 'Name,Email,Event,Source,Status,Amount,Registered';
          const body = filtered.map(r =>
            `"${(r.coach?.name ?? r.name ?? '').replace(/"/g, '""')}","${r.email.replace(/"/g, '""')}","${getCampaignDisplayName(r.campaign_id).replace(/"/g, '""')}","${r.source ?? ''}","${r.status}","${r.amount_paid_pence != null ? (r.amount_paid_pence / 100).toFixed(2) : ''}","${new Date(r.created_at).toLocaleDateString('en-GB')}"`
          ).join('\n');
          const blob = new Blob([header + '\n' + body], { type: 'text/csv' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = `coachdog_campaign_${campaignFilter}.csv`; a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Event registrations</h3>
                <p className="text-sm text-slate-500 mt-0.5">Paid ticket purchases and free member claims from event landing pages</p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={campaignFilter}
                  onChange={e => setCampaignFilter(e.target.value)}
                  className="text-sm border border-slate-200 rounded-lg px-3 py-2 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                >
                  {campaignIds.map(id => (
                    <option key={id} value={id}>{id === 'all' ? 'All events' : getCampaignDisplayName(id)}</option>
                  ))}
                </select>
                <button
                  onClick={downloadCsv}
                  disabled={filtered.length === 0}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download size={14} /> Export CSV
                </button>
              </div>
            </div>

            {filtered.length === 0 ? (
              <p className="text-slate-400 text-sm py-4">No registrations yet - they'll appear here once people submit the form on the event page.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Name</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Email</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Event</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Source</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Status</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Amount</th>
                      <th className="text-left py-2 font-semibold text-slate-500 text-xs uppercase tracking-wide">Registered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(reg => (
                      <tr key={reg.id} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="py-2.5 pr-4 font-medium text-slate-800">{reg.coach?.name ?? reg.name ?? ' - '}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{reg.email}</td>
                        <td className="py-2.5 pr-4">
                          <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">{getCampaignDisplayName(reg.campaign_id)}</span>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-400 text-xs">{reg.source ?? ' - '}</td>
                        <td className="py-2.5 pr-4">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            reg.status === 'paid' ? 'text-green-700 bg-green-50'
                            : reg.status === 'free' ? 'text-blue-700 bg-blue-50'
                            : 'text-slate-500 bg-slate-100'
                          }`}>
                            {reg.status === 'paid' ? 'Paid' : reg.status === 'free' ? 'Free' : reg.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">
                          {reg.amount_paid_pence != null ? `£${(reg.amount_paid_pence / 100).toFixed(2)}` : ' - '}
                        </td>
                        <td className="py-2.5 text-slate-400 whitespace-nowrap">
                          {new Date(reg.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── HEALTH CHECK TAB ── */}
      {activeTab === 'healthCheck' && (() => {
        const filteredLeads = healthCheckLeads.filter(l => {
          if (healthCheckFilter === 'new') return !l.is_existing_coach;
          if (healthCheckFilter === 'existing') return l.is_existing_coach;
          return true;
        });

        const downloadCsv = () => {
          const header = 'Name,Email,Status,Archetype,Stage,Score,Opted In,Completed';
          const body = filteredLeads.map(l =>
            `"${(l.first_name ?? '').replace(/"/g, '""')}","${l.email.replace(/"/g, '""')}","${l.is_existing_coach ? 'Existing coach' : 'New lead'}","${l.archetype ?? ''}","${l.stage ?? ''}","${l.overall ?? ''}","${l.marketing_opt_in ? 'Yes' : 'No'}","${l.completed_at ? new Date(l.completed_at).toLocaleDateString('en-GB') : ''}"`
          ).join('\n');
          const blob = new Blob([header + '\n' + body], { type: 'text/csv' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = 'coachdog_health_check_leads.csv'; a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Health check leads</h3>
                <p className="text-sm text-slate-500 mt-0.5">Coaches who completed the Coach Business Health Check</p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={healthCheckFilter}
                  onChange={e => setHealthCheckFilter(e.target.value as 'all' | 'new' | 'existing')}
                  className="text-sm border border-slate-200 rounded-lg px-3 py-2 text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-300"
                >
                  <option value="all">All ({healthCheckLeads.length})</option>
                  <option value="new">New leads ({healthCheckLeads.filter(l => !l.is_existing_coach).length})</option>
                  <option value="existing">Existing coaches ({healthCheckLeads.filter(l => l.is_existing_coach).length})</option>
                </select>
                <button
                  onClick={downloadCsv}
                  disabled={filteredLeads.length === 0}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:border-rose-300 hover:text-rose-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download size={14} /> Export CSV
                </button>
              </div>
            </div>

            {filteredLeads.length === 0 ? (
              <p className="text-slate-400 text-sm py-4">
                {healthCheckLeads.length === 0 ? 'No leads yet - they\'ll appear here once a coach completes the health check.' : 'No leads match this filter.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Name</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Email</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Status</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Archetype</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Stage</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Score</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Opted In</th>
                      <th className="text-left py-2 font-semibold text-slate-500 text-xs uppercase tracking-wide">Completed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeads.map(lead => (
                      <tr key={lead.id} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="py-2.5 pr-4 font-medium text-slate-800">{lead.first_name ?? ' - '}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{lead.email}</td>
                        <td className="py-2.5 pr-4">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${lead.is_existing_coach ? 'text-indigo-700 bg-indigo-50' : 'text-emerald-700 bg-emerald-50'}`}>
                            {lead.is_existing_coach ? 'Existing coach' : 'New lead'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4">
                          <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">{lead.archetype ?? ' - '}</span>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">{lead.stage ?? ' - '}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{lead.overall ?? ' - '}</td>
                        <td className="py-2.5 pr-4">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${lead.marketing_opt_in ? 'text-green-700 bg-green-50' : 'text-slate-500 bg-slate-100'}`}>
                            {lead.marketing_opt_in ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-400 whitespace-nowrap">
                          {lead.completed_at ? new Date(lead.completed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ' - '}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── PREPAYMENTS TAB ── */}
      {activeTab === 'prepayments' && (() => {
        const downloadCsv = () => {
          const header = 'Email,Amount Paid,Code,Redeemed,Redeemed At,Created';
          const body = prepaymentCredits.map(c =>
            `"${c.email.replace(/"/g, '""')}","${(c.amount_paid_pence / 100).toFixed(2)}","${c.promo_code}","${c.redeemed ? 'Yes' : 'No'}","${c.redeemed_at ? new Date(c.redeemed_at).toLocaleDateString('en-GB') : ''}","${new Date(c.created_at).toLocaleDateString('en-GB')}"`
          ).join('\n');
          const blob = new Blob([header + '\n' + body], { type: 'text/csv' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = 'coachdog_prepayment_credits.csv'; a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Lifetime pre-payments</h3>
                <p className="text-sm text-slate-500 mt-0.5">Not-yet-accredited partner-school coaches who paid upfront for a one-time redemption code</p>
              </div>
              <button
                onClick={downloadCsv}
                disabled={prepaymentCredits.length === 0}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>

            {prepaymentCredits.length === 0 ? (
              <p className="text-slate-400 text-sm py-4">No pre-payments yet - they'll appear here once a coach pays via /partner-prepay.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Email</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Amount Paid</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Code</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Status</th>
                      <th className="text-left py-2 pr-4 font-semibold text-slate-500 text-xs uppercase tracking-wide">Redeemed</th>
                      <th className="text-left py-2 font-semibold text-slate-500 text-xs uppercase tracking-wide">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prepaymentCredits.map(credit => (
                      <tr key={credit.id} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="py-2.5 pr-4 text-slate-600">{credit.email}</td>
                        <td className="py-2.5 pr-4 font-medium text-slate-800">£{(credit.amount_paid_pence / 100).toFixed(2)}</td>
                        <td className="py-2.5 pr-4">
                          <span className="font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">{credit.promo_code}</span>
                        </td>
                        <td className="py-2.5 pr-4">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${credit.redeemed ? 'text-green-700 bg-green-50' : 'text-amber-700 bg-amber-50'}`}>
                            {credit.redeemed ? 'Redeemed' : 'Unredeemed'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-400 whitespace-nowrap">
                          {credit.redeemed_at ? new Date(credit.redeemed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ' - '}
                        </td>
                        <td className="py-2.5 text-slate-400 whitespace-nowrap">
                          {new Date(credit.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

    </div>
  );
};
