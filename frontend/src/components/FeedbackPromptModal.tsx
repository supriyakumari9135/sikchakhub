import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Star, X, MessageSquareHeart, Send, CheckCircle2, Sparkles, Clock } from 'lucide-react';
import { apiUrl } from '../config/api';

interface FeedbackPromptModalProps {
  userRole: 'TEACHER' | 'EMPLOYER';
  token: string | null;
  userId?: string;
  externalOpen?: boolean;
  onExternalClose?: () => void;
}

export const FeedbackPromptModal: React.FC<FeedbackPromptModalProps> = ({
  userRole,
  token,
  userId,
  externalOpen = false,
  onExternalClose,
}) => {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  const { data: statusData } = useQuery({
    queryKey: ['my-feedback-status', userId],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/v1/feedback/my-status'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },
    enabled: Boolean(token && userId),
  });

  const hasSubmitted = Boolean(statusData?.hasSubmitted);

  // Sync external manual open
  useEffect(() => {
    if (externalOpen) {
      setIsOpen(true);
      setErrorMsg(null);
    }
  }, [externalOpen]);

  // Ask again and again on dashboard visits if the user hasn't submitted feedback yet
  useEffect(() => {
    if (!token || !statusData || hasSubmitted) return;

    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 2500);

    return () => clearTimeout(timer);
  }, [token, statusData, hasSubmitted]);

  // Re-ask after 3 minutes if dismissed with "Remind Me Later" while still active in dashboard
  const handleRemindLater = () => {
    setIsOpen(false);
    if (onExternalClose) onExternalClose();
    if (!hasSubmitted) {
      setTimeout(() => {
        setIsOpen(true);
      }, 180000);
    }
  };

  const handleClose = () => {
    setIsOpen(false);
    if (onExternalClose) onExternalClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (comment.trim().length < 5) {
      setErrorMsg('Please write at least 5 characters about your experience.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/v1/feedback'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rating,
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.message || 'Could not submit your review.');
        return;
      }

      setSubmittedSuccess(true);
      queryClient.invalidateQueries({ queryKey: ['my-feedback-status'] });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error while submitting feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const activeStars = hoverRating || rating;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-md rounded-3xl border border-orange-100 shadow-2xl overflow-hidden relative">
        {/* Warm Gradient Header */}
        <div className="bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 p-5 text-white relative">
          <button
            type="button"
            onClick={handleRemindLater}
            className="absolute top-4 right-4 p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0">
              <MessageSquareHeart className="w-6 h-6 text-white" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                <Sparkles className="w-3 h-3" />
                {userRole === 'TEACHER' ? 'Job Seeker Feedback' : 'Job Poster Feedback'}
              </span>
              <h3 className="text-lg font-black tracking-tight mt-0.5 font-serif">
                How is your SikchaKhub experience?
              </h3>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6">
          {submittedSuccess ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-emerald-600">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="text-lg font-black text-slate-900 font-serif">
                Thank You for Your Review!
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your feedback has been sent to our Admin team. Once approved, it will be featured on the SikchaKhub landing page!
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white font-bold text-xs shadow-md hover:shadow-lg transition cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                {userRole === 'TEACHER'
                  ? 'Your honest review helps other teachers discover verified schools & coaching institutes.'
                  : 'Share how SikchaKhub helps your institution hire verified teaching faculty faster.'}
              </p>

              {/* Interactive Star Rating */}
              <div className="bg-orange-50/60 border border-orange-100 rounded-2xl p-3.5 text-center space-y-1.5">
                <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                  Tap to Rate ({rating} / 5)
                </span>
                <div className="flex items-center justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className="p-1 transition-transform hover:scale-125 cursor-pointer"
                    >
                      <Star
                        className={`w-7 h-7 transition-colors ${
                          star <= activeStars
                            ? 'fill-amber-400 text-amber-500 drop-shadow-xs'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Comment Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Your Review *
                </label>
                <textarea
                  rows={3}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={
                    userRole === 'TEACHER'
                      ? 'e.g. Found a great PGT Physics role directly without any agency fees!'
                      : 'e.g. Hired 3 qualified NEET faculty members within a week!'
                  }
                  className="w-full text-xs p-3 rounded-2xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-orange-500 focus:ring-4 focus:ring-orange-100 outline-none resize-none transition"
                />
              </div>

              {errorMsg && (
                <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleRemindLater}
                  className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Ask Me Later</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-[1.4] py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs shadow-md shadow-orange-500/25 flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Submitting...' : 'Submit Review'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
