/**
 * Classifies a coach's social/contact link (platform label + URL) into the
 * category that decides how it's displayed - a dedicated "Booking Link" or
 * "Enquiry Form" button, a plain social icon, etc.
 *
 * Single source of truth: this used to be copied by hand into both the
 * coach dashboard's profile editor and the public coach profile page (three
 * separate times in the public page alone), and the copies drifted out of
 * sync - e.g. a coach using Paperbell for scheduling could add it in their
 * own editor but it wouldn't show as a booking link on their public profile.
 * Adding a new platform (or fixing one) here now fixes it everywhere at once.
 */
export type LinkCategory = 'booking' | 'enquiry' | 'social' | 'website' | 'email' | 'phone' | 'other';

export const classifyLink = (link: { platform?: string; url?: string; type?: string }): LinkCategory => {
  const p = (link.platform || '').toLowerCase();
  const u = (link.url || '').toLowerCase();
  if (link.type === 'email' || p.includes('email') || u.startsWith('mailto:')) return 'email';
  if (link.type === 'tel' || p.includes('phone') || p.includes('mobile') || u.startsWith('tel:')) return 'phone';
  if (
    p.includes('booking') || p.includes('appointment') || p.includes('schedule') ||
    p.includes('calendly') || p.includes('cal.com') || p.includes('google calendar') ||
    p.includes('microsoft bookings') || p.includes('highlevel') || p.includes('gohighlevel') ||
    p.includes('paperbell') || p.includes('acuity') ||
    u.includes('calendly.com') || u.includes('cal.com') || u.includes('calendar.google.com') ||
    u.includes('calendar.app.google') || u.includes('bookings.microsoft.com') ||
    u.includes('leadconnectorhq.com') || u.includes('msgsndr.com') || u.includes('gohighlevel.com') ||
    u.includes('paperbell.com') || u.includes('acuityscheduling.com')
  ) return 'booking';
  if (
    p.includes('form') || p.includes('enquiry') || p.includes('typeform') || p.includes('jotform') || p.includes('tally') ||
    u.includes('forms.gle') || u.includes('typeform.com') || u.includes('jotform.com') || u.includes('tally.so')
  ) return 'enquiry';
  if (
    ['linkedin', 'instagram', 'x / twitter', 'twitter', 'facebook', 'tiktok', 'youtube'].some(s => p.includes(s)) ||
    u.includes('youtube.com') || u.includes('youtu.be')
  ) return 'social';
  if (p === 'website' || p.includes('website')) return 'website';
  return 'other';
};
