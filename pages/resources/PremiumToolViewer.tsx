import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronRight, Lock, Sparkles } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { PREMIUM_TOOLS } from '../../constants/premiumTools';

const isPaidMember = (coach: any) =>
  coach && ['trial', 'active', 'lifetime'].includes(coach.subscriptionStatus || '');

const Breadcrumb: React.FC<{ title: string }> = ({ title }) => (
  <div className="bg-slate-50 border-b border-slate-100 print:hidden">
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-1.5 text-sm text-slate-500">
      <Link to="/resources" className="hover:text-emerald-700 transition-colors font-medium">Resources</Link>
      <ChevronRight className="h-4 w-4 flex-shrink-0" />
      <Link to="/resources/premium" className="hover:text-emerald-700 transition-colors font-medium">Premium Resources</Link>
      <ChevronRight className="h-4 w-4 flex-shrink-0" />
      <span className="text-slate-900 font-medium">{title}</span>
    </div>
  </div>
);

export const PremiumToolViewer: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, coach } = useAuth();
  const hasPremiumAccess = isAuthenticated && isPaidMember(coach);

  const tool = PREMIUM_TOOLS.find(t => t.slug === slug && !t.hidden);

  if (!tool) {
    return (
      <div className="min-h-screen bg-white">
        <Breadcrumb title="Not found" />
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-24 text-center">
          <h2 className="text-2xl font-bold text-slate-900 mb-3">This tool isn't available yet</h2>
          <p className="text-slate-500 mb-8">It may not have been released yet, or the link is incorrect.</p>
          <Link
            to="/resources/premium"
            className="inline-flex items-center gap-2 bg-slate-900 text-white font-bold px-7 py-3.5 rounded-xl shadow-lg transition-all hover:-translate-y-0.5"
          >
            Back to Premium Resources
          </Link>
        </div>
      </div>
    );
  }

  if (!hasPremiumAccess) {
    return (
      <div className="min-h-screen bg-white">
        <Breadcrumb title={tool.title} />
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-24 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-amber-100 text-amber-600 rounded-2xl mb-6">
            <Lock className="h-7 w-7" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-3">Premium Resource</h2>
          <p className="text-slate-500 mb-8">This tool is available to CoachDog paid plan members, including the free trial.</p>
          <Link
            to="/pricing"
            className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white font-bold px-7 py-3.5 rounded-xl shadow-lg shadow-amber-500/30 transition-all hover:-translate-y-0.5"
          >
            <Sparkles className="h-5 w-5" />
            View CoachDog Plans
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Breadcrumb title={tool.title} />
      <iframe
        title={tool.title}
        src={`/resources/${tool.filename}`}
        className="flex-1 w-full border-0"
        style={{ minHeight: 'calc(100vh - 49px)' }}
      />
    </div>
  );
};
