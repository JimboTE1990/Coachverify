import { supabase } from '../lib/supabase';
import { Coach, Review, SocialLink, Specialty, Format, ProductReview } from '../types';

// Hidden test/internal profiles - excluded from all public directory listings
const HIDDEN_PROFILE_IDS = [
  '78fcccb5-95e1-4412-87ec-5ee1d0456d92',
  // Ania James (ac50acfe-a493-4559-b1a2-fd56a6eac0d5) - visible until end of Dec 2026, then re-hide
];

// Re-export supabase for use in other components
export { supabase };

// ============================================================================
// COACH SERVICES
// ============================================================================

export const getCoaches = async (): Promise<Coach[]> => {
  // Show coaches with active subscriptions (trial or active)
  // Trial coaches are auto-verified to appear immediately (for scalability)
  // Only paid coaches require manual verification
  const { data: coaches, error } = await supabase
    .from('coach_profiles')
    .select('*')
    .in('subscription_status', ['trial', 'active', 'lifetime']) // Show all coaches with active subscriptions
    .or('subscription_status.eq.trial,subscription_status.eq.lifetime,is_verified.eq.true') // Trial/lifetime coaches OR verified coaches
    .not('id', 'in', `(${HIDDEN_PROFILE_IDS.join(',')})`) // Exclude hidden/test profiles
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching coaches:', error);
    return [];
  }

  // Filter out expired trials on the client side (since Supabase doesn't support date comparisons in .or())
  const now = new Date();
  const activeCoaches = (coaches || []).filter((coach: any) => {
    // If subscription_status is 'trial', check if trial has expired
    if (coach.subscription_status === 'trial' && coach.trial_ends_at) {
      const trialEnd = new Date(coach.trial_ends_at);
      return trialEnd >= now; // Only include if trial hasn't expired
    }
    // For non-trial statuses (active, lifetime), always include
    return true;
  });

  return mapCoachProfiles(activeCoaches);
};

// Admin-only: fetches ALL coaches regardless of subscription status (includes expired)
export const adminGetAllCoaches = async (): Promise<Coach[]> => {
  const { data, error } = await supabase
    .from('coach_profiles')
    .select('*')
    .not('id', 'in', `(${HIDDEN_PROFILE_IDS.join(',')})`)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching all coaches:', error);
    return [];
  }

  const now = new Date();
  return mapCoachProfiles((data || []).map((coach: any) => {
    // Mark expired trials as 'expired' so the admin sees the real status
    if (coach.subscription_status === 'trial' && coach.trial_ends_at) {
      const trialEnd = new Date(coach.trial_ends_at);
      if (trialEnd < now) return { ...coach, subscription_status: 'expired' };
    }
    return coach;
  }));
};

export const getCoachById = async (id: string): Promise<Coach | null> => {
  console.log('[getCoachById Debug] Fetching coach with id:', id);

  // Try UUID lookup first
  let { data: coach, error } = await supabase
    .from('coach_profiles')
    .select('*')
    .eq('id', id)
    .single();

  console.log('[getCoachById Debug] Raw data from database:', coach);
  console.log('[getCoachById Debug] intro_video_url from DB:', coach?.intro_video_url);

  // If not found by UUID, try custom URL slug lookup
  if ((error || !coach) && id && !id.includes('-')) {
    const { data: coachBySlug } = await supabase
      .from('coach_profiles')
      .select('*')
      .eq('custom_url', id)
      .single();
    if (coachBySlug) coach = coachBySlug;
  } else if (error && !coach) {
    // Could be a custom slug that looks like it has hyphens (e.g. paul-smith)
    const { data: coachBySlug } = await supabase
      .from('coach_profiles')
      .select('*')
      .eq('custom_url', id)
      .maybeSingle();
    if (coachBySlug) coach = coachBySlug;
  }

  if (!coach) {
    if (error) console.error('Error fetching coach:', error);
    return null;
  }

  const resolvedId = coach.id;

  // Fetch reviews separately (review_token intentionally excluded - never expose to client)
  const { data: reviews } = await supabase
    .from('reviews')
    .select('id,coach_id,author_name,rating,review_text,is_flagged,created_at,is_verified_client,coach_reply,coach_reply_date,coaching_period,verification_status,verified_at,reviewer_location,spam_score,spam_reasons,is_spam,spam_category')
    .eq('coach_id', resolvedId)
    .eq('is_flagged', false)
    .order('created_at', { ascending: false });

  // Fetch social links
  const { data: socialLinks } = await supabase
    .from('social_links')
    .select('*')
    .eq('coach_id', resolvedId)
    .order('display_order', { ascending: true });

  const mappedCoach = mapCoachProfile(coach);
  mappedCoach.reviews = (reviews || []).map(mapReview);
  mappedCoach.socialLinks = (socialLinks || []).map(mapSocialLink);

  return mappedCoach;
};

/**
 * Check if a custom URL slug is available (not already taken by another coach)
 * Returns true if available, false if taken
 */
export const checkCustomUrlAvailability = async (slug: string, currentCoachId: string): Promise<boolean> => {
  const { data } = await supabase
    .from('coaches')
    .select('id')
    .eq('custom_url', slug)
    .neq('id', currentCoachId)
    .maybeSingle();
  return !data;
};

export const getCoachByUserId = async (userId: string): Promise<Coach | null> => {
  console.log('[getCoachByUserId] Fetching coach profile for user_id:', userId);

  const { data: coach, error } = await supabase
    .from('coach_profiles')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error) {
    console.error('[getCoachByUserId] Error fetching coach by user_id:', error);
    console.error('[getCoachByUserId] Error code:', error.code);
    console.error('[getCoachByUserId] Error message:', error.message);
    console.error('[getCoachByUserId] Error details:', error.details);
    console.error('[getCoachByUserId] Error hint:', error.hint);
    return null;
  }

  console.log('[getCoachByUserId] Successfully fetched coach:', coach ? 'YES' : 'NO');

  if (!coach) return null;

  // Fetch reviews separately (review_token intentionally excluded - never expose to client)
  const { data: reviews } = await supabase
    .from('reviews')
    .select('id,coach_id,author_name,rating,review_text,is_flagged,created_at,is_verified_client,coach_reply,coach_reply_date,coaching_period,verification_status,verified_at,reviewer_location,spam_score,spam_reasons,is_spam,spam_category')
    .eq('coach_id', coach.id)
    .eq('is_flagged', false)
    .order('created_at', { ascending: false });

  // Fetch social links
  const { data: socialLinks } = await supabase
    .from('social_links')
    .select('*')
    .eq('coach_id', coach.id)
    .order('display_order', { ascending: true });

  const mappedCoach = mapCoachProfile(coach);
  mappedCoach.reviews = (reviews || []).map(mapReview);
  mappedCoach.socialLinks = (socialLinks || []).map(mapSocialLink);

  return mappedCoach;
};

export const updateCoach = async (coach: Coach): Promise<boolean> => {
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    console.error('User not authenticated');
    return false;
  }

  // Build update object with only defined fields.
  // NOTE: is_verified, subscription_status, billing_cycle, emcc_verified, icf_verified,
  // verification_status are intentionally excluded - they must only be written by
  // server-side edge functions (Stripe webhook, verification functions) via the service role.
  const updateData: any = {
    name: coach.name,
    email: coach.email,
    phone_number: coach.phoneNumber || null,
    photo_url: coach.photoUrl,
    banner_image_url: coach.bannerImageUrl || null,
    bio: coach.bio || '',
    location: coach.location,
    hourly_rate: coach.hourlyRate,
    years_experience: coach.yearsExperience,
    documents_submitted: coach.documentsSubmitted,
    two_factor_enabled: coach.twoFactorEnabled,
  };

  // Add optional fields only if they are defined
  if (coach.trialEndsAt !== undefined) updateData.trial_ends_at = coach.trialEndsAt;
  if (coach.lastPaymentDate !== undefined) updateData.last_payment_date = coach.lastPaymentDate;

  // Enhanced profile fields (only add if defined)
  if (coach.accreditationBody !== undefined) updateData.accreditation_body = coach.accreditationBody;
  if (coach.accreditationLevel !== undefined) updateData.accreditation_level = coach.accreditationLevel;
  // emcc_verified, emcc_verified_at, icf_verified, icf_verified_at are server-only - omitted
  if (coach.emccProfileUrl !== undefined) updateData.emcc_profile_url = coach.emccProfileUrl;
  if (coach.icfAccreditationLevel !== undefined) updateData.icf_accreditation_level = coach.icfAccreditationLevel;
  if (coach.icfProfileUrl !== undefined) updateData.icf_profile_url = coach.icfProfileUrl;
  if (coach.additionalCertifications !== undefined) updateData.additional_certifications = coach.additionalCertifications;
  if (coach.coachingHours !== undefined) updateData.coaching_hours = coach.coachingHours;
  if (coach.locationCity !== undefined) updateData.location_city = coach.locationCity;
  if (coach.locationRadius !== undefined) updateData.location_radius = coach.locationRadius;
  if (coach.locationIsCustom !== undefined) updateData.location_is_custom = coach.locationIsCustom;
  if (coach.country !== undefined) updateData.country = coach.country;
  // Only set custom_url if it's a valid string (not empty), otherwise set to null
  if (coach.customUrl !== undefined) {
    updateData.custom_url = coach.customUrl && coach.customUrl.trim() ? coach.customUrl : null;
  }
  if (coach.qualifications !== undefined) updateData.qualifications = coach.qualifications;
  if (coach.acknowledgements !== undefined) updateData.acknowledgements = coach.acknowledgements;
  if (coach.mainCoachingCategories !== undefined) updateData.main_coaching_categories = coach.mainCoachingCategories;
  if (coach.coachingExpertise !== undefined) updateData.coaching_expertise = coach.coachingExpertise;
  if (coach.cpdQualifications !== undefined) updateData.cpd_qualifications = coach.cpdQualifications;
  if (coach.coachingLanguages !== undefined) updateData.coaching_languages = coach.coachingLanguages;
  if (coach.secondaryAccreditations !== undefined) updateData.secondary_accreditations = coach.secondaryAccreditations;
  if (coach.gender !== undefined) updateData.gender = coach.gender;
  if (coach.currency !== undefined) updateData.currency = coach.currency;
  if (coach.introVideoUrl !== undefined) {
    console.log('[updateCoach Debug] introVideoUrl value:', coach.introVideoUrl);
    console.log('[updateCoach Debug] Setting intro_video_url to:', coach.introVideoUrl || null);
    updateData.intro_video_url = coach.introVideoUrl || null;
  }

  // Specialties and formats as JSONB columns
  if (coach.specialties !== undefined) updateData.specialties = coach.specialties;
  if (coach.availableFormats !== undefined) updateData.formats = coach.availableFormats;
  if (coach.certifications !== undefined) updateData.certifications = coach.certifications;

  // Cancellation fields (only add if defined)
  if (coach.cancelledAt !== undefined) updateData.cancelled_at = coach.cancelledAt;
  if (coach.subscriptionEndsAt !== undefined) updateData.subscription_ends_at = coach.subscriptionEndsAt;
  if (coach.cancelReason !== undefined) updateData.cancel_reason = coach.cancelReason;
  if (coach.cancelFeedback !== undefined) updateData.cancel_feedback = coach.cancelFeedback;
  if (coach.dataRetentionPreference !== undefined) updateData.data_retention_preference = coach.dataRetentionPreference;
  if (coach.scheduledDeletionAt !== undefined) updateData.scheduled_deletion_at = coach.scheduledDeletionAt;

  // Update main coach record (use 'coaches' table directly, not 'coach_profiles' view)
  console.log('[updateCoach Debug] Full updateData object:', updateData);
  console.log('[updateCoach Debug] intro_video_url in updateData:', updateData.intro_video_url);
  console.log('[updateCoach Debug] Attempting update for coach.id:', coach.id, 'user.id:', user.id);

  const { data: updateResult, error: coachError } = await supabase
    .from('coaches')
    .update(updateData)
    .eq('id', coach.id)
    .eq('user_id', user.id)
    .select();

  console.log('[updateCoach Debug] Update result:', updateResult);
  console.log('[updateCoach Debug] Update error:', coachError);

  if (coachError) {
    console.error('Error updating coach:', coachError);
    console.error('Error details:', coachError.message, coachError.details, coachError.hint);
    return false;
  }

  // Update social links with error handling
  try {
    await updateCoachSocialLinks(coach.id, coach.socialLinks || []);
  } catch (error: any) {
    console.error('[updateCoach] Failed to update social links:', error);
    // Don't fail the entire update if social links fail
    // User will see their other changes saved, and we'll log the specific error
  }

  return true;
};

export const registerCoach = async (
  email: string,
  password: string,
  name: string
): Promise<Coach | null> => {
  // Sign up the user
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
  });

  if (authError || !authData.user) {
    console.error('Error creating user:', authError);
    return null;
  }

  // Create coach profile
  const { data: coach, error: coachError } = await supabase
    .from('coaches')
    .insert({
      user_id: authData.user.id,
      name,
      email,
      photo_url: 'https://picsum.photos/200/200?grayscale',
      bio: 'Profile under construction.',
      location: 'Remote',
      hourly_rate: 0,
      years_experience: 0,
      subscription_status: 'onboarding',
      billing_cycle: 'monthly',
    })
    .select()
    .single();

  if (coachError || !coach) {
    console.error('Error creating coach profile:', coachError);
    return null;
  }

  // Add default specialty
  const { data: generalSpecialty } = await supabase
    .from('specialties')
    .select('id')
    .eq('name', 'General')
    .single();

  if (generalSpecialty) {
    await supabase.from('coach_specialties').insert({
      coach_id: coach.id,
      specialty_id: generalSpecialty.id,
    });
  }

  // Add default format
  const { data: onlineFormat } = await supabase
    .from('formats')
    .select('id')
    .eq('name', 'Online')
    .single();

  if (onlineFormat) {
    await supabase.from('coach_formats').insert({
      coach_id: coach.id,
      format_id: onlineFormat.id,
    });
  }

  return await getCoachById(coach.id);
};


export const verifyCoachLicense = async (
  body: string,
  regNumber: string,
  coachId: string,
  fullName: string,
  accreditationLevel?: string,
  country?: string,
  location?: string // NEW: For ICF location (City, Country)
): Promise<{ verified: boolean; reason?: string; pendingManualReview?: boolean }> => {
  console.log('[verifyCoachLicense] Starting verification:', { body, regNumber, coachId, fullName });

  // Validate required fields
  if (!coachId || !fullName || !regNumber) {
    return {
      verified: false,
      reason: 'Missing required information for verification'
    };
  }

  try {
    if (body === 'EMCC') {
      // Call EMCC URL verification edge function (new method)
      const { data, error } = await supabase.functions.invoke('verify-emcc-url', {
        body: {
          coachId,
          fullName,
          profileUrl: regNumber, // regNumber now contains the EMCC profile URL
          accreditationLevel
        }
      });

      if (error) {
        console.error('[verifyCoachLicense] EMCC verification error:', error);
        return {
          verified: false,
          reason: error.message || 'Verification service error'
        };
      }

      console.log('[verifyCoachLicense] EMCC verification result:', data);
      return {
        verified: data.verified || false,
        reason: data.reason,
        pendingManualReview: data.pendingManualReview || false
      };

    } else if (body === 'ICF') {
      // Call ICF URL verification edge function (new method)
      const { data, error } = await supabase.functions.invoke('verify-icf-url', {
        body: {
          coachId,
          fullName,
          profileUrl: regNumber, // regNumber now contains the ICF directory URL
          location: location || '', // Location is required for ICF
          accreditationLevel: accreditationLevel || ''
        }
      });

      if (error) {
        console.error('[verifyCoachLicense] ICF verification error:', error);
        return {
          verified: false,
          reason: error.message || 'Verification service error'
        };
      }

      console.log('[verifyCoachLicense] ICF verification result:', data);
      return {
        verified: data.verified || false,
        reason: data.reason,
        pendingManualReview: data.pendingManualReview || false
      };

    } else if (body === 'AC') {
      // Call AC verification edge function
      const { data, error } = await supabase.functions.invoke('verify-ac-accreditation', {
        body: {
          profileUrl: regNumber, // regNumber contains the AC member profile URL
          coachName: fullName
        }
      });

      if (error) {
        console.error('[verifyCoachLicense] AC verification error:', error);
        return {
          verified: false,
          reason: error.message || 'Verification service error'
        };
      }

      console.log('[verifyCoachLicense] AC verification result:', data);

      if (!data.verified) {
        return {
          verified: false,
          reason: data.errorMessage || 'Could not verify AC accreditation'
        };
      }

      // Update coach with AC verification details
      await supabase
        .from('coaches')
        .update({
          ac_verified: true,
          ac_verified_at: new Date().toISOString(),
          ac_level: data.level || 'AC Accredited Coach',
          ac_profile_url: regNumber
        })
        .eq('id', coachId);

      return {
        verified: true,
        reason: 'AC accreditation verified successfully'
      };

    } else {
      // For other accreditation bodies, skip verification for now
      console.log('[verifyCoachLicense] Skipping verification for body:', body);
      return {
        verified: true,
        reason: `Verification not required for ${body}`
      };
    }
  } catch (error) {
    console.error('[verifyCoachLicense] Unexpected error:', error);
    return {
      verified: false,
      reason: error instanceof Error ? error.message : 'Unknown verification error'
    };
  }
};

// ============================================================================
// REVIEW SERVICES
// ============================================================================

export const addReview = async (
  coachId: string,
  authorName: string,
  rating: number,
  reviewText: string,
  coachingPeriod: string,
  location?: string,
  reviewToken?: string, // Optional token - will be generated if not provided
  reviewerSocialUrl?: string
): Promise<Review | null> => {
  // Import spam detection (dynamic import to avoid circular dependencies)
  const { detectSpam, getSpamMessage } = await import('../utils/spamDetection');

  // Run spam detection before submitting
  const spamCheck = detectSpam(reviewText, authorName);

  // If spam is detected with high confidence, reject the review
  if (spamCheck.isSpam && spamCheck.confidence >= 70) {
    console.warn('[addReview] Spam detected:', spamCheck);
    throw new Error(getSpamMessage(spamCheck));
  }

  // Generate token if not provided
  const token = reviewToken || generateReviewToken();

  // TEMPORARY: Insert without spam columns until migration is run
  // TODO: Add spam columns back after running 20260116_spam_detection_and_comments.sql
  const { data: review, error } = await supabase
    .from('reviews')
    .insert({
      coach_id: coachId,
      author_name: authorName,
      rating,
      review_text: reviewText,
      coaching_period: coachingPeriod,
      reviewer_location: location || null,
      reviewer_social_url: reviewerSocialUrl || null,
      review_token: token, // Store token for ownership verification
      // spam_score: spamCheck.confidence,
      // spam_reasons: spamCheck.reasons,
      // is_spam: spamCheck.isSpam,
      // spam_category: spamCheck.category || null,
    })
    .select()
    .single();

  if (error) {
    console.error('Error adding review:', error);
    return null;
  }

  const mappedReview = mapReview(review);
  // Add token to response so it can be stored in localStorage
  (mappedReview as any).token = token;

  return mappedReview;
};

// Helper function to generate secure review token
const generateReviewToken = (): string => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

/**
 * Delete a review (requires token for ownership verification)
 */
export const deleteReview = async (
  reviewId: string,
  reviewToken: string
): Promise<boolean> => {
  console.log('[deleteReview] Attempting to delete review:', { reviewId });

  // Verify token matches before deleting
  const { data: review } = await supabase
    .from('reviews')
    .select('review_token')
    .eq('id', reviewId)
    .single();

  if (!review || review.review_token !== reviewToken) {
    console.error('[deleteReview] Invalid token or review not found');
    return false;
  }

  const { error } = await supabase
    .from('reviews')
    .delete()
    .eq('id', reviewId);

  if (error) {
    console.error('[deleteReview] Error deleting review:', error);
    return false;
  }

  console.log('[deleteReview] Successfully deleted review');
  return true;
};

/**
 * Update a review (requires token for ownership verification)
 */
export const updateReview = async (
  reviewId: string,
  reviewToken: string,
  updates: {
    rating?: number;
    reviewText?: string;
    authorName?: string;
    coachingPeriod?: string;
    location?: string;
  }
): Promise<Review | null> => {
  console.log('[updateReview] Attempting to update review:', { reviewId });

  // Verify token matches before updating
  const { data: review } = await supabase
    .from('reviews')
    .select('review_token')
    .eq('id', reviewId)
    .single();

  if (!review || review.review_token !== reviewToken) {
    console.error('[updateReview] Invalid token or review not found');
    return null;
  }

  // Build update object with snake_case field names
  const updateData: Record<string, any> = {};
  if (updates.rating !== undefined) updateData.rating = updates.rating;
  if (updates.reviewText !== undefined) updateData.review_text = updates.reviewText;
  if (updates.authorName !== undefined) updateData.author_name = updates.authorName;
  if (updates.coachingPeriod !== undefined) updateData.coaching_period = updates.coachingPeriod;
  if (updates.location !== undefined) updateData.reviewer_location = updates.location;

  const { data: updatedReview, error } = await supabase
    .from('reviews')
    .update(updateData)
    .eq('id', reviewId)
    .select()
    .single();

  if (error) {
    console.error('[updateReview] Error updating review:', error);
    return null;
  }

  console.log('[updateReview] Successfully updated review');
  return mapReview(updatedReview);
};

export const toggleFlagReview = async (
  coachId: string,
  reviewId: string
): Promise<boolean> => {
  const { data: review } = await supabase
    .from('reviews')
    .select('is_flagged')
    .eq('id', reviewId)
    .single();

  if (!review) return false;

  const { error } = await supabase
    .from('reviews')
    .update({ is_flagged: !review.is_flagged })
    .eq('id', reviewId)
    .eq('coach_id', coachId);

  if (error) {
    console.error('Error flagging review:', error);
    return false;
  }

  return true;
};

export const addCoachReply = async (
  reviewId: string,
  coachReply: string
): Promise<Review | null> => {
  const { data: review, error } = await supabase
    .from('reviews')
    .update({
      coach_reply: coachReply,
      coach_reply_date: new Date().toISOString(),
    })
    .eq('id', reviewId)
    .select()
    .single();

  if (error) {
    console.error('Error adding coach reply:', error);
    return null;
  }

  return mapReview(review);
};

export const verifyReview = async (
  reviewId: string,
  coachId: string
): Promise<boolean> => {
  console.log('[verifyReview] Attempting to verify review:', { reviewId, coachId });

  const { data, error } = await supabase
    .from('reviews')
    .update({
      verification_status: 'verified',
      verified_at: new Date().toISOString(),
    })
    .eq('id', reviewId)
    .eq('coach_id', coachId)
    .select();

  if (error) {
    console.error('[verifyReview] Error:', error);
    console.error('[verifyReview] Error details:', {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint
    });
    return false;
  }

  console.log('[verifyReview] Success! Updated rows:', data);
  return true;
};

export const flagReview = async (
  reviewId: string,
  coachId: string
): Promise<boolean> => {
  console.log('[flagReview] Attempting to flag review:', { reviewId, coachId });

  const { data, error } = await supabase
    .from('reviews')
    .update({
      verification_status: 'flagged',
    })
    .eq('id', reviewId)
    .eq('coach_id', coachId)
    .select();

  if (error) {
    console.error('[flagReview] Error:', error);
    console.error('[flagReview] Error details:', {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint
    });
    return false;
  }

  console.log('[flagReview] Success! Updated rows:', data);
  return true;
};

export const resetReviewVerification = async (
  reviewId: string,
  coachId: string
): Promise<boolean> => {
  const { error } = await supabase
    .from('reviews')
    .update({
      verification_status: 'unverified',
      verified_at: null,
    })
    .eq('id', reviewId)
    .eq('coach_id', coachId);

  if (error) {
    console.error('Error resetting review verification:', error);
    return false;
  }

  return true;
};

// ============================================================================
// REVIEW COMMENT SERVICES
// ============================================================================

/**
 * Add a comment to a review (coach response)
 */
export const addReviewComment = async (
  reviewId: string,
  coachId: string,
  coachName: string,
  commentText: string
): Promise<boolean> => {
  const { error } = await supabase
    .from('review_comments')
    .insert({
      review_id: reviewId,
      author_id: coachId,
      author_name: coachName,
      text: commentText,
    })
    .select();

  if (error) {
    console.error('[addReviewComment] Error:', error);
    return false;
  }

  return true;
};

/**
 * Get all comments for a review
 */
export const getReviewComments = async (reviewId: string): Promise<any[]> => {
  const { data: comments, error } = await supabase
    .from('review_comments')
    .select('*')
    .eq('review_id', reviewId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('[getReviewComments] Error:', error);
    return [];
  }

  return comments || [];
};

/**
 * Flag a review as spam with AI validation
 * Returns validation result showing whether the flag is legitimate
 */
export const flagReviewAsSpam = async (
  reviewId: string,
  coachId: string,
  coachReason?: string
): Promise<{
  success: boolean;
  isLegitimateFlag: boolean;
  confidence: number;
  analysis: string;
}> => {
  console.log('[flagReviewAsSpam] Flagging review as spam:', { reviewId, coachId });

  // Get the review to validate
  const { data: review, error: fetchError } = await supabase
    .from('reviews')
    .select('review_text, author_name, spam_score, spam_reasons, spam_category')
    .eq('id', reviewId)
    .eq('coach_id', coachId)
    .single();

  if (fetchError || !review) {
    console.error('[flagReviewAsSpam] Error fetching review:', fetchError);
    return {
      success: false,
      isLegitimateFlag: false,
      confidence: 0,
      analysis: 'Failed to fetch review for validation'
    };
  }

  // Import spam validation (dynamic import)
  const { validateCoachSpamFlag } = await import('../utils/spamDetection');

  // Validate the coach's spam flag
  const validation = validateCoachSpamFlag(
    review.review_text,
    review.author_name,
    coachReason
  );

  console.log('[flagReviewAsSpam] Validation result:', validation);

  // Update the review with spam flag
  const { error: updateError } = await supabase
    .from('reviews')
    .update({
      is_spam: true,
      spam_score: Math.max(review.spam_score || 0, validation.confidence),
      spam_category: review.spam_category || 'suspicious',
      spam_reasons: [
        ...(review.spam_reasons || []),
        `Coach flagged as spam${coachReason ? `: ${coachReason}` : ''}`
      ]
    })
    .eq('id', reviewId)
    .eq('coach_id', coachId);

  if (updateError) {
    console.error('[flagReviewAsSpam] Error updating review:', updateError);
    return {
      success: false,
      isLegitimateFlag: validation.isLegitimateFlag,
      confidence: validation.confidence,
      analysis: validation.analysis
    };
  }

  console.log('[flagReviewAsSpam] Successfully flagged review');
  return {
    success: true,
    isLegitimateFlag: validation.isLegitimateFlag,
    confidence: validation.confidence,
    analysis: validation.analysis
  };
};

// ============================================================================
// SEARCH & MATCHING SERVICES
// ============================================================================

export const searchCoaches = async (filters: {
  specialty?: string;
  format?: string;
  minRate?: number;
  maxRate?: number;
  location?: string;
}): Promise<Coach[]> => {
  // Show coaches with active subscriptions (trial or active)
  // Trial coaches are auto-visible, paid coaches need verification
  let query = supabase
    .from('coach_profiles')
    .select('*')
    .in('subscription_status', ['trial', 'active', 'lifetime']) // Only show coaches with active subscriptions
    .or('subscription_status.eq.trial,subscription_status.eq.lifetime,is_verified.eq.true') // Trial/lifetime coaches OR verified coaches
    .not('id', 'in', `(${HIDDEN_PROFILE_IDS.join(',')})`); // Exclude hidden/test profiles

  if (filters.specialty) {
    query = query.contains('specialties', [filters.specialty]);
  }

  if (filters.format) {
    query = query.contains('formats', [filters.format]);
  }

  if (filters.minRate) {
    query = query.gte('hourly_rate', filters.minRate);
  }

  if (filters.maxRate) {
    query = query.lte('hourly_rate', filters.maxRate);
  }

  if (filters.location) {
    query = query.ilike('location', `%${filters.location}%`);
  }

  const { data, error } = await query.order('avg_rating', { ascending: false });

  if (error) {
    console.error('Error searching coaches:', error);
    return [];
  }

  return mapCoachProfiles(data || []);
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

const updateCoachSpecialties = async (coachId: string, specialties: Specialty[]) => {
  // Delete existing
  await supabase.from('coach_specialties').delete().eq('coach_id', coachId);

  // Get specialty IDs
  const { data: specialtyData } = await supabase
    .from('specialties')
    .select('id, name')
    .in('name', specialties);

  if (specialtyData) {
    await supabase.from('coach_specialties').insert(
      specialtyData.map((s) => ({
        coach_id: coachId,
        specialty_id: s.id,
      }))
    );
  }
};

const updateCoachFormats = async (coachId: string, formats: Format[]) => {
  await supabase.from('coach_formats').delete().eq('coach_id', coachId);

  const { data: formatData } = await supabase
    .from('formats')
    .select('id, name')
    .in('name', formats);

  if (formatData) {
    await supabase.from('coach_formats').insert(
      formatData.map((f) => ({
        coach_id: coachId,
        format_id: f.id,
      }))
    );
  }
};

const updateCoachCertifications = async (coachId: string, certifications: string[]) => {
  await supabase.from('certifications').delete().eq('coach_id', coachId);

  if (certifications.length > 0) {
    await supabase.from('certifications').insert(
      certifications.map((cert) => ({
        coach_id: coachId,
        name: cert,
      }))
    );
  }
};

const updateCoachSocialLinks = async (coachId: string, socialLinks: SocialLink[]) => {
  console.log('[updateCoachSocialLinks] Updating social links for coach:', coachId, 'Links:', socialLinks);

  // Delete existing social links
  const { error: deleteError } = await supabase.from('social_links').delete().eq('coach_id', coachId);

  if (deleteError) {
    console.error('[updateCoachSocialLinks] Error deleting existing social links:', deleteError);
    throw new Error(`Failed to delete social links: ${deleteError.message}`);
  }

  // Insert new social links
  if (socialLinks.length > 0) {
    const { error: insertError } = await supabase.from('social_links').insert(
      socialLinks.map((link, index) => ({
        coach_id: coachId,
        platform: link.platform,
        url: link.url,
        display_order: index,
      }))
    );

    if (insertError) {
      console.error('[updateCoachSocialLinks] Error inserting social links:', insertError);
      throw new Error(`Failed to insert social links: ${insertError.message}`);
    }

    console.log('[updateCoachSocialLinks] Successfully saved', socialLinks.length, 'social links');
  } else {
    console.log('[updateCoachSocialLinks] No social links to save (empty array)');
  }
};

const mapCoachProfile = (data: any): Coach => {
  return {
    id: data.id,
    name: data.name,
    email: data.email,
    phoneNumber: data.phone_number,
    photoUrl: data.photo_url || '/logo-image-only.png',
    bannerImageUrl: data.banner_image_url || '/coachdog-logo.png',
    specialties: data.specialties || [],
    bio: data.bio || '',
    socialLinks: [],
    hourlyRate: data.hourly_rate || 0,
    yearsExperience: data.years_experience || 0,
    certifications: data.certifications || [],
    isVerified: data.is_verified || false,
    availableFormats: data.formats || [],
    location: data.location || 'Remote',
    reviews: [],
    documentsSubmitted: data.documents_submitted || false,
    createdAt: data.created_at,
    subscriptionStatus: (() => {
      const status = data.subscription_status || 'onboarding';
      // Auto-detect expired trials: if status is 'trial' but trial_ends_at is in the past, treat as expired
      if (status === 'trial' && data.trial_ends_at && new Date(data.trial_ends_at) < new Date()) {
        return 'expired';
      }
      return status;
    })(),
    trialEndsAt: data.trial_ends_at,
    trialUsed: data.trial_used || false,
    billingCycle: data.billing_cycle || null,
    lastPaymentDate: data.last_payment_date,
    twoFactorEnabled: data.two_factor_enabled || false,

    // Enhanced profile fields
    accreditationBody: data.accreditation_body,
    accreditationLevel: data.accreditation_level,
    emccVerified: data.emcc_verified,
    emccVerifiedAt: data.emcc_verified_at,
    emccProfileUrl: data.emcc_profile_url,
    icfVerified: data.icf_verified,
    icfVerifiedAt: data.icf_verified_at,
    icfAccreditationLevel: data.icf_accreditation_level,
    icfProfileUrl: data.icf_profile_url,
    acVerified: data.ac_verified,
    acVerifiedAt: data.ac_verified_at,
    acLevel: data.ac_level,
    acProfileUrl: data.ac_profile_url,
    additionalCertifications: data.additional_certifications,
    coachingHours: data.coaching_hours,
    locationCity: data.location_city,
    locationRadius: data.location_radius,
    locationIsCustom: data.location_is_custom,
    qualifications: data.qualifications,
    acknowledgements: data.acknowledgements,
    averageRating: data.average_rating,
    totalReviews: data.total_reviews,
    mainCoachingCategories: data.main_coaching_categories,
    coachingExpertise: data.coaching_expertise,
    cpdQualifications: data.cpd_qualifications,
    coachingLanguages: data.coaching_languages,
    secondaryAccreditations: data.secondary_accreditations || [],
    gender: data.gender,
    referralSource: data.referral_source || null,
    country: data.country || 'United Kingdom',
    customUrl: data.custom_url || null,
    currency: data.currency || 'GBP',
    introVideoUrl: data.intro_video_url || undefined,

    // Cancellation tracking (Phase 2)
    cancelledAt: data.cancelled_at,
    subscriptionEndsAt: data.subscription_ends_at,
    cancelReason: data.cancel_reason,
    cancelFeedback: data.cancel_feedback,
    dataRetentionPreference: data.data_retention_preference,
    scheduledDeletionAt: data.scheduled_deletion_at,
    deletionRequestedAt: data.deletion_requested_at,

    // Profile visibility & access (Phase 2)
    profileVisible: data.profile_visible,
    dashboardAccess: data.dashboard_access,

    // Stripe integration (Phase 2, for future use)
    stripeCustomerId: data.stripe_customer_id,
    stripeSubscriptionId: data.stripe_subscription_id,
  };
};

const mapCoachProfiles = (data: any[]): Coach[] => {
  return data.map(mapCoachProfile);
};

const mapReview = (data: any): Review => {
  return {
    id: data.id,
    coachId: data.coach_id,
    author: data.author_name,
    authorPhotoUrl: data.author_photo_url,
    rating: data.rating,
    text: data.review_text || '',
    isFlagged: data.is_flagged || false,
    date: new Date(data.created_at).toISOString().split('T')[0],
    isVerifiedClient: data.is_verified_client || false,
    coachReply: data.coach_reply || undefined,
    coachReplyDate: data.coach_reply_date ? new Date(data.coach_reply_date).toISOString().split('T')[0] : undefined,
    coachingPeriod: data.coaching_period || undefined,
    verificationStatus: data.verification_status || 'unverified',
    verifiedAt: data.verified_at ? new Date(data.verified_at).toISOString().split('T')[0] : undefined,
    location: data.reviewer_location || undefined,

    // Spam detection fields
    spamScore: data.spam_score,
    spamReasons: data.spam_reasons || [],
    isSpam: data.is_spam || false,
    spamCategory: data.spam_category,
  };
};

const mapSocialLink = (data: any): SocialLink => {
  return {
    id: data.id,
    platform: data.platform,
    url: data.url,
  };
};

const getSessionId = (): string => {
  let sessionId = sessionStorage.getItem('session_id');
  if (!sessionId) {
    sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    sessionStorage.setItem('session_id', sessionId);
  }
  return sessionId;
};

// ============================================================================
// ANALYTICS SERVICES
// ============================================================================

// Track profile view
export const trackProfileView = async (coachId: string): Promise<void> => {
  console.log('[Analytics] trackProfileView called with coachId:', coachId);
  try {
    const sessionId = getSessionId();
    console.log('[Analytics] Session ID:', sessionId);

    // Check if this session already viewed this profile in last 30 minutes
    console.log('[Analytics] Checking for recent view...');
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: recentView, error: checkError } = await supabase
      .from('profile_views')
      .select('id')
      .eq('coach_id', coachId)
      .eq('session_id', sessionId)
      .gte('viewed_at', thirtyMinutesAgo)
      .maybeSingle();

    if (checkError) {
      console.error('[Analytics] Error checking for recent view:', checkError);
    }
    console.log('[Analytics] Recent view check result:', recentView);

    // If already viewed recently, don't track again
    if (recentView) {
      console.log('[Analytics] Profile view already tracked for this session');
      return;
    }

    // Track the view
    console.log('[Analytics] Inserting new profile view...');
    const { data: insertData, error: insertError } = await supabase.from('profile_views').insert({
      coach_id: coachId,
      viewed_at: new Date().toISOString(),
      viewer_user_agent: navigator.userAgent,
      referrer: document.referrer || 'direct',
      session_id: sessionId
    });

    console.log('[Analytics] Insert completed:', { data: insertData, error: insertError });

    if (insertError) {
      console.error('[Analytics] Error inserting profile view:', insertError);
      return;
    }

    console.log('[Analytics] Profile view tracked successfully', { coachId, sessionId });
  } catch (error) {
    console.error('[Analytics] Error tracking profile view:', error);
    // Don't throw - analytics failures shouldn't break user experience
  }
};

// Track contact click (email, phone, booking, whatsapp, social media, website)
export const trackContactClick = async (
  coachId: string,
  clickType: 'email' | 'phone' | 'booking' | 'whatsapp' | 'linkedin' | 'instagram' | 'facebook' | 'youtube' | 'twitter' | 'website'
): Promise<void> => {
  try {
    const sessionId = getSessionId();

    await supabase.from('contact_clicks').insert({
      coach_id: coachId,
      click_type: clickType,
      session_id: sessionId,
      clicked_at: new Date().toISOString(),
      referrer: document.referrer || 'direct',
      user_agent: navigator.userAgent
    });

    console.log(`[Analytics] ${clickType} click tracked successfully`);
  } catch (error) {
    console.error(`[Analytics] Error tracking ${clickType} click:`, error);
    // Don't throw - analytics failures shouldn't break user experience
  }
};

// Get analytics for a specific coach
export interface CoachAnalytics {
  totalViews: number;
  viewsLast7Days: number;
  viewsLast30Days: number;
  viewsByDay: { date: string; views: number }[];
  topReferrers: { referrer: string; count: number }[];
  totalContactClicks: number;
  contactClicksLast7Days: number;
  contactClicksLast30Days: number;
  clicksByType: { type: string; count: number }[];
}

export const getCoachAnalytics = async (coachId: string): Promise<CoachAnalytics> => {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

    // Total views - count all profile views
    const { count: totalViewsCount, error: totalViewsError } = await supabase
      .from('profile_views')
      .select('*', { count: 'exact', head: true })
      .eq('coach_id', coachId);

    if (totalViewsError) {
      console.error('[Analytics] Error fetching total views:', totalViewsError);
    }

    // Views last 7 days
    const { data: views7Days, error: views7Error } = await supabase
      .from('profile_views')
      .select('id')
      .eq('coach_id', coachId)
      .gte('viewed_at', sevenDaysAgo);

    if (views7Error) {
      console.error('[Analytics] Error fetching 7-day views:', views7Error);
    }

    // Views last 30 days
    const { data: views30Days, error: views30Error } = await supabase
      .from('profile_views')
      .select('id')
      .eq('coach_id', coachId)
      .gte('viewed_at', thirtyDaysAgo);

    if (views30Error) {
      console.error('[Analytics] Error fetching 30-day views:', views30Error);
    }

    // Views by day (last 30 days)
    const { data: viewsRaw } = await supabase
      .from('profile_views')
      .select('viewed_at')
      .eq('coach_id', coachId)
      .gte('viewed_at', thirtyDaysAgo)
      .order('viewed_at', { ascending: true });

    // Group by day
    const viewsByDay = viewsRaw?.reduce((acc: any[], view: any) => {
      const date = new Date(view.viewed_at).toISOString().split('T')[0];
      const existing = acc.find(item => item.date === date);
      if (existing) {
        existing.views++;
      } else {
        acc.push({ date, views: 1 });
      }
      return acc;
    }, []) || [];

    // Top referrers (last 30 days)
    const { data: referrersRaw } = await supabase
      .from('profile_views')
      .select('referrer')
      .eq('coach_id', coachId)
      .gte('viewed_at', thirtyDaysAgo);

    const referrerCounts = referrersRaw?.reduce((acc: any, view: any) => {
      const ref = view.referrer || 'direct';
      acc[ref] = (acc[ref] || 0) + 1;
      return acc;
    }, {}) || {};

    const topReferrers = Object.entries(referrerCounts)
      .map(([referrer, count]) => ({ referrer, count: count as number }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Contact clicks - all time
    const { data: allContactClicks } = await supabase
      .from('contact_clicks')
      .select('id')
      .eq('coach_id', coachId);

    // Contact clicks - last 7 days
    const { data: contactClicks7Days } = await supabase
      .from('contact_clicks')
      .select('id')
      .eq('coach_id', coachId)
      .gte('clicked_at', sevenDaysAgo);

    // Contact clicks - last 30 days
    const { data: contactClicks30Days } = await supabase
      .from('contact_clicks')
      .select('click_type')
      .eq('coach_id', coachId)
      .gte('clicked_at', thirtyDaysAgo);

    // Group contact clicks by type
    const clicksByType = contactClicks30Days?.reduce((acc: any, click: any) => {
      const type = click.click_type;
      const existing = acc.find((item: any) => item.type === type);
      if (existing) {
        existing.count++;
      } else {
        acc.push({ type, count: 1 });
      }
      return acc;
    }, []) || [];

    console.log('[Analytics] Analytics data:', {
      totalViews: totalViewsCount || 0,
      viewsLast7Days: views7Days?.length || 0,
      viewsLast30Days: views30Days?.length || 0,
      viewsByDayLength: viewsByDay.length,
      topReferrersLength: topReferrers.length,
      totalContactClicks: allContactClicks?.length || 0
    });

    return {
      totalViews: totalViewsCount || 0,
      viewsLast7Days: views7Days?.length || 0,
      viewsLast30Days: views30Days?.length || 0,
      viewsByDay,
      topReferrers,
      totalContactClicks: allContactClicks?.length || 0,
      contactClicksLast7Days: contactClicks7Days?.length || 0,
      contactClicksLast30Days: contactClicks30Days?.length || 0,
      clicksByType
    };
  } catch (error) {
    console.error('[Analytics] Error fetching analytics:', error);
    return {
      totalViews: 0,
      viewsLast7Days: 0,
      viewsLast30Days: 0,
      viewsByDay: [],
      topReferrers: []
    };
  }
};

// ============================================================================
// DELETE ACCOUNT SERVICES
// ============================================================================

/**
 * Request account deletion
 * - Schedules deletion for end of billing period
 * - Permanent deletion occurs 30 days after effective date
 * - Requires subscription to be cancelled first
 */
export const requestAccountDeletion = async (
  coachId: string,
  reason?: string
): Promise<boolean> => {
  try {
    // Get current subscription info
    const { data: coach, error: fetchError } = await supabase
      .from('coaches')
      .select('subscription_ends_at, subscription_status, trial_ends_at, cancelled_at')
      .eq('id', coachId)
      .single();

    if (fetchError || !coach) {
      console.error('[DeleteAccount] Error fetching coach:', fetchError);
      return false;
    }

    // Calculate deletion dates
    const now = new Date();
    let effectiveDate: Date;

    // Effective date is end of subscription (or tomorrow if no active subscription)
    if (coach.subscription_ends_at) {
      effectiveDate = new Date(coach.subscription_ends_at);
    } else if (coach.subscription_status === 'trial' && coach.trial_ends_at) {
      effectiveDate = new Date(coach.trial_ends_at);
    } else {
      // No active subscription - effective tomorrow
      effectiveDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    }

    // Permanent deletion is 30 days after effective date
    const permanentDate = new Date(effectiveDate.getTime() + 30 * 24 * 60 * 60 * 1000);

    // Schedule deletion
    const { error: updateError } = await supabase
      .from('coaches')
      .update({
        deletion_requested_at: now.toISOString(),
        deletion_effective_date: effectiveDate.toISOString(),
        deletion_permanent_date: permanentDate.toISOString(),
        deletion_reason: reason || null,
        can_restore: true,
      })
      .eq('id', coachId);

    if (updateError) {
      console.error('[DeleteAccount] Error scheduling deletion:', updateError);
      return false;
    }

    console.log('[DeleteAccount] Deletion scheduled successfully');
    return true;
  } catch (error) {
    console.error('[DeleteAccount] Error:', error);
    throw error;
  }
};

/**
 * Restore a deleted account (within 30-day window)
 * - Clears all deletion fields
 * - Reactivates subscription (if within valid period)
 * - Makes profile visible again
 */
export const restoreAccount = async (coachId: string): Promise<boolean> => {
  try {
    // Get current deletion status
    const { data: coach, error: fetchError } = await supabase
      .from('coaches')
      .select('deletion_permanent_date, can_restore, subscription_status')
      .eq('id', coachId)
      .single();

    if (fetchError || !coach) {
      console.error('[RestoreAccount] Error fetching coach:', fetchError);
      return false;
    }

    // Check if still within restoration window
    const now = new Date();
    const permanentDate = coach.deletion_permanent_date
      ? new Date(coach.deletion_permanent_date)
      : null;

    if (!permanentDate || now > permanentDate || !coach.can_restore) {
      throw new Error('Restoration window has expired');
    }

    // Restore account
    const { error: updateError } = await supabase
      .from('coaches')
      .update({
        subscription_status: 'active', // Or could be calculated based on previous status
        profile_visible: true,
        deletion_requested_at: null,
        deletion_effective_date: null,
        deletion_permanent_date: null,
        deletion_reason: null,
        restored_at: now.toISOString(),
        restored_by: coachId, // Self-restoration (could be admin email for manual restore)
      })
      .eq('id', coachId);

    if (updateError) {
      console.error('[RestoreAccount] Error restoring account:', updateError);
      return false;
    }

    console.log('[RestoreAccount] Account restored successfully');
    return true;
  } catch (error) {
    console.error('[RestoreAccount] Error:', error);
    throw error;
  }
};

// ---------------------------------------------------------------------------
// ICF Certificate OCR Verification
// ---------------------------------------------------------------------------
export interface IcfCertOcrResult {
  verified: boolean;
  confidence: number;
  extractedData: {
    credentialNumber: string | null;
    fullName: string | null;
    credentialLevel: string | null;
    expiryDate: string | null;
  };
  matchDetails: { nameMatch: boolean; levelMatch: boolean; notExpired: boolean };
  reason: string;
}

export const verifyIcfCertificate = async (
  coachId: string,
  fullName: string,
  accreditationLevel: string,
  imageBase64: string,
  imageMediaType = 'image/jpeg'
): Promise<IcfCertOcrResult> => {
  const { data, error } = await supabase.functions.invoke('verify-icf-certificate-ocr', {
    body: { coachId, fullName, accreditationLevel, imageBase64, imageMediaType },
  });

  if (error) {
    console.error('[verifyIcfCertificate] Edge function error:', error);
    return {
      verified: false,
      confidence: 0,
      extractedData: { credentialNumber: null, fullName: null, credentialLevel: null, expiryDate: null },
      matchDetails: { nameMatch: false, levelMatch: false, notExpired: false },
      reason: 'Certificate verification is currently unavailable - please try again or contact support',
    };
  }

  return data as IcfCertOcrResult;
};

// ---------------------------------------------------------------------------
// EMCC Certificate OCR Verification (DEV / PREVIEW only)
// ---------------------------------------------------------------------------
export interface EmccCertOcrResult {
  verified: boolean;
  confidence: number;
  extractedData: {
    eiaNumber: string | null;
    fullName: string | null;
    accreditationLevel: string | null;
    expiryDate: string | null;
  };
  matchDetails: { nameMatch: boolean; eiaMatch: boolean; levelMatch: boolean };
  reason: string;
  // True when the certificate has no EIA number to cross-check (e.g. newer
  // SmartCertificate.com-verified templates) but otherwise looks genuine -
  // held for manual admin review rather than auto-verified or rejected.
  pendingManualReview?: boolean;
}

export const verifyEmccCertificate = async (
  coachId: string,
  fullName: string,
  eiaNumber: string | undefined,
  accreditationLevel: string | undefined,
  imageBase64: string,
  imageMediaType = 'image/jpeg'
): Promise<EmccCertOcrResult> => {
  const { data, error } = await supabase.functions.invoke('verify-emcc-certificate-ocr', {
    body: { coachId, fullName, eiaNumber, accreditationLevel, imageBase64, imageMediaType },
  });

  if (error) {
    console.error('[verifyEmccCertificate] Edge function error:', error);
    return {
      verified: false,
      confidence: 0,
      extractedData: { eiaNumber: null, fullName: null, accreditationLevel: null, expiryDate: null },
      matchDetails: { nameMatch: false, eiaMatch: false, levelMatch: false },
      reason: 'Certificate verification is currently unavailable - please try again or contact support',
      pendingManualReview: false,
    };
  }

  return data as EmccCertOcrResult;
};

// ============================================================================
// PRODUCT REVIEW SERVICES
// ============================================================================

const mapProductReview = (data: any, reviewerPhotoUrl?: string): ProductReview => ({
  id: data.id,
  reviewerId: data.reviewer_id ?? undefined,
  reviewerName: data.reviewer_name,
  reviewerTitle: data.reviewer_title ?? undefined,
  reviewerPhotoUrl,
  rating: data.rating,
  text: data.review_text,
  source: data.source ?? 'site',
  sourceUrl: data.source_url ?? undefined,
  date: new Date(data.created_at).toISOString().split('T')[0],
});

export const getProductReviews = async (): Promise<ProductReview[]> => {
  const { data, error } = await supabase
    .from('product_reviews')
    .select('id, reviewer_id, reviewer_name, reviewer_title, rating, review_text, source, source_url, created_at')
    .eq('is_approved', true)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[getProductReviews] Error:', error);
    return [];
  }

  const rows = data || [];

  // Fetch CoachDog profile photos for reviewers who have accounts
  const reviewerIds = rows.map(r => r.reviewer_id).filter((id): id is string => !!id);
  const photoMap: Record<string, string> = {};
  if (reviewerIds.length > 0) {
    const { data: coaches } = await supabase
      .from('coach_profiles')
      .select('user_id, photo_url')
      .in('user_id', reviewerIds);
    (coaches || []).forEach(c => {
      if (c.photo_url) photoMap[c.user_id] = c.photo_url;
    });
  }

  return rows.map(r => mapProductReview(r, photoMap[r.reviewer_id] ?? undefined));
};

export const addProductReview = async (review: {
  reviewerName: string;
  reviewerTitle?: string;
  rating: number;
  text: string;
}): Promise<ProductReview | null> => {
  // Route through the submit-product-review edge function.
  // Direct PostgREST INSERT consistently fails with 42501 because the Supabase
  // JS client does not reliably attach the user JWT to the request, causing
  // PostgREST to treat it as anon (no INSERT policy). The edge function reads
  // the JWT from the Authorization header and validates it server-side.
  const { data, error } = await supabase.functions.invoke('submit-product-review', {
    body: {
      reviewerName: review.reviewerName,
      reviewerTitle: review.reviewerTitle,
      rating: review.rating,
      text: review.text,
    },
  });

  if (error || !data?.review) {
    console.error('[addProductReview] Error:', error || data);
    return null;
  }

  return mapProductReview(data.review);
};

export const approveProductReview = async (reviewId: string): Promise<boolean> => {
  const { error } = await supabase
    .from('product_reviews')
    .update({ is_approved: true })
    .eq('id', reviewId);

  if (error) {
    console.error('[approveProductReview] Error:', error);
    return false;
  }
  return true;
};

export const deleteProductReview = async (reviewId: string): Promise<boolean> => {
  const { error } = await supabase
    .from('product_reviews')
    .delete()
    .eq('id', reviewId);

  if (error) {
    console.error('[deleteProductReview] Error:', error);
    return false;
  }
  return true;
};

/**
 * Fetch pending or approved reviews via the admin edge function (service role).
 * Required because the SELECT RLS policy only exposes is_approved=true rows.
 */
export const adminGetProductReviews = async (
  filter: 'pending' | 'approved',
  adminPassword: string
): Promise<ProductReview[]> => {
  const action = filter === 'pending' ? 'list-pending' : 'list-approved';
  const { data, error } = await supabase.functions.invoke('admin-product-review', {
    body: { action },
    headers: { 'x-admin-password': adminPassword },
  });

  if (error || !data?.reviews) {
    console.error(`[adminGetProductReviews] Error (${filter}):`, error || data);
    return [];
  }

  return (data.reviews as any[]).map(r => mapProductReview(r));
};

/** @deprecated RLS blocks unapproved rows - use adminGetProductReviews('pending') instead. */
export const getPendingProductReviews = async (): Promise<ProductReview[]> => {
  return [];
};

/**
 * Approve or delete a product review via the admin-product-review edge function.
 * Requires the admin password (stored in VITE_ADMIN_PASSWORD env var).
 */
export const adminActionProductReview = async (
  action: 'approve' | 'delete',
  reviewId: string,
  adminPassword: string
): Promise<boolean> => {
  const { data, error } = await supabase.functions.invoke('admin-product-review', {
    body: { action, reviewId },
    headers: { 'x-admin-password': adminPassword },
  });

  if (error || !data?.success) {
    console.error('[adminActionProductReview] Error:', error || data);
    return false;
  }
  return true;
};

// ============================================================================
// TKI Questionnaire Results
// ============================================================================

export interface TKIResult {
  id: string;
  coach_id: string;
  answers: Record<number, 'A' | 'B'>;
  scores: Record<string, number>;
  dominant_mode: string;
  completed_at: string;
}

export const saveTKIResult = async (
  coachId: string,
  answers: Record<number, 'A' | 'B'>,
  scores: Record<string, number>,
  dominantMode: string
): Promise<{ id: string; completed_at: string } | null> => {
  const { data, error } = await supabase
    .from('tki_results')
    .insert({ coach_id: coachId, answers, scores, dominant_mode: dominantMode })
    .select('id, completed_at')
    .single();

  if (error) {
    console.error('[saveTKIResult] Error:', error);
    return null;
  }
  return data;
};

export const getTKIResults = async (coachId: string): Promise<TKIResult[]> => {
  const { data, error } = await supabase
    .from('tki_results')
    .select('*')
    .eq('coach_id', coachId)
    .order('completed_at', { ascending: false });

  if (error) {
    console.error('[getTKIResults] Error:', error);
    return [];
  }
  return data ?? [];
};

export const deleteTKIResult = async (resultId: string): Promise<boolean> => {
  const { error } = await supabase
    .from('tki_results')
    .delete()
    .eq('id', resultId);

  if (error) {
    console.error('[deleteTKIResult] Error:', error);
    return false;
  }
  return true;
};

// ── Event registrations ───────────────────────────────────────────────────────

export interface EventRegistrationRow {
  id: string; campaign_id: string; name: string | null; email: string; source: string | null;
  status: string; amount_paid_pence: number | null; paid_at: string | null; created_at: string;
  coach_id: string | null; coach: { name: string } | null;
}

/**
 * Reads event_registrations via a password-verified edge function (service
 * role), same pattern as adminGetProductReviews - the admin dashboard's
 * "auth" is just a shared password, not a real Supabase login, so it can't
 * rely on RLS policies scoped to the authenticated role.
 */
export const adminGetEventRegistrations = async (adminPassword: string): Promise<EventRegistrationRow[]> => {
  const { data, error } = await supabase.functions.invoke('admin-event-registrations', {
    body: {},
    headers: {
      'x-admin-password': adminPassword,
      'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
    },
  });

  if (error || !data?.registrations) {
    console.error('[adminGetEventRegistrations]', error || data);
    return [];
  }
  return data.registrations as EventRegistrationRow[];
};

// ── Health check leads ────────────────────────────────────────────────────────

export interface HealthCheckLeadRow {
  id: string; first_name: string | null; email: string; marketing_opt_in: boolean;
  archetype: string | null; sticking_point: string | null; stage: string | null;
  overall: number | null; areas: Record<string, number> | null; sides: Record<string, number> | null;
  completed_at: string | null; source: string | null; created_at: string;
  is_existing_coach: boolean;
}

/**
 * Reads health_check_leads via a password-verified edge function (service
 * role), same pattern as adminGetEventRegistrations.
 */
export const adminGetHealthCheckLeads = async (adminPassword: string): Promise<HealthCheckLeadRow[]> => {
  const { data, error } = await supabase.functions.invoke('admin-health-check-leads', {
    body: {},
    headers: {
      'x-admin-password': adminPassword,
      'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
    },
  });

  if (error || !data?.leads) {
    console.error('[adminGetHealthCheckLeads]', error || data);
    return [];
  }
  return data.leads as HealthCheckLeadRow[];
};

export interface PrepaymentCreditRow {
  id: string; email: string; amount_paid_pence: number; promo_code: string;
  redeemed: boolean; redeemed_at: string | null; coach_id: string | null; created_at: string;
}

/**
 * Reads prepayment_credits via a password-verified edge function (service
 * role), same pattern as adminGetHealthCheckLeads.
 */
export const adminGetPrepaymentCredits = async (adminPassword: string): Promise<PrepaymentCreditRow[]> => {
  const { data, error } = await supabase.functions.invoke('admin-prepayment-credits', {
    body: {},
    headers: {
      'x-admin-password': adminPassword,
      'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
    },
  });

  if (error || !data?.credits) {
    console.error('[adminGetPrepaymentCredits]', error || data);
    return [];
  }
  return data.credits as PrepaymentCreditRow[];
};
