import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Star,
  CheckCircle2,
  XCircle,
  Trash2,
  MessageSquare,
  Clock,
  GraduationCap,
  Building2,
  RefreshCw,
} from 'lucide-react';
import { apiUrl } from '../../config/api';

interface AdminFeedbackManagerProps {
  token: string | null;
  onFeedbackToast?: (message: string, type?: 'success' | 'error') => void;
}

export const AdminFeedbackManager: React.FC<AdminFeedbackManagerProps> = ({
  token,
  onFeedbackToast,
}) => {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-feedback-list', statusFilter],
    queryFn: async () => {
      const qs = statusFilter !== 'ALL' ? `?status=${statusFilter}` : '';
      const res = await fetch(apiUrl(`/api/v1/feedback/admin${qs}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },
    enabled: Boolean(token),
  });

  const reviews: any[] = data?.reviews || [];
  const counts = data?.counts || { total: 0, pending: 0, approved: 0, rejected: 0 };

  const handleStatusUpdate = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    setUpdatingId(id);
    try {
      const res = await fetch(apiUrl(`/api/v1/feedback/admin/${id}/status`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.(
          status === 'APPROVED'
            ? 'Review approved and published to Landing Page!'
            : 'Review rejected.',
          'success'
        );
        queryClient.invalidateQueries({ queryKey: ['admin-feedback-list'] });
        queryClient.invalidateQueries({ queryKey: ['approved-reviews'] });
      } else {
        onFeedbackToast?.(result.message || 'Failed to update review.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error updating review.', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setUpdatingId(id);
    try {
      const res = await fetch(apiUrl(`/api/v1/feedback/admin/${id}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.('Review deleted.', 'success');
        queryClient.invalidateQueries({ queryKey: ['admin-feedback-list'] });
        queryClient.invalidateQueries({ queryKey: ['approved-reviews'] });
      }
    } catch {
      onFeedbackToast?.('Failed to delete review.', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Total Reviews</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{counts.total}</p>
        </div>
        <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 shadow-2xs">
          <p className="text-[11px] font-bold text-amber-700 uppercase">Pending Approval</p>
          <p className="text-2xl font-black text-amber-700 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 shadow-2xs">
          <p className="text-[11px] font-bold text-emerald-700 uppercase">Approved (Live)</p>
          <p className="text-2xl font-black text-emerald-700 mt-1">{counts.approved}</p>
        </div>
        <div className="bg-rose-50/60 p-4 rounded-2xl border border-rose-200 shadow-2xs">
          <p className="text-[11px] font-bold text-rose-700 uppercase">Rejected</p>
          <p className="text-2xl font-black text-rose-700 mt-1">{counts.rejected}</p>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-serif flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-orange-500" />
              User Reviews & Platform Feedback Moderation
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Approve reviews from Job Seekers & Job Posters to display them above the landing page footer.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
            <button
              onClick={() => refetch()}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading reviews...</div>
        ) : reviews.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">No reviews in this filter</p>
          </div>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/40 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-900">{rev.userName}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        rev.userRole === 'EMPLOYER'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-orange-50 text-orange-700 border-orange-200'
                      }`}
                    >
                      {rev.userRole === 'EMPLOYER' ? (
                        <Building2 className="w-3 h-3" />
                      ) : (
                        <GraduationCap className="w-3 h-3" />
                      )}
                      {rev.userRole === 'EMPLOYER' ? 'Job Poster' : 'Job Seeker'}
                    </span>

                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                        rev.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : rev.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {rev.status}
                    </span>

                    <div className="flex items-center gap-0.5 ml-1">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3.5 h-3.5 ${
                            s <= rev.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {rev.organizationOrTitle && (
                    <p className="text-[11px] font-semibold text-slate-500">
                      {rev.organizationOrTitle}
                    </p>
                  )}

                  <p className="text-xs text-slate-700 leading-relaxed bg-white p-3 rounded-xl border border-slate-100">
                    "{rev.comment}"
                  </p>

                  <p className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Submitted {new Date(rev.createdAt).toLocaleString()}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2 shrink-0">
                  {rev.status !== 'APPROVED' && (
                    <button
                      disabled={updatingId === rev.id}
                      onClick={() => handleStatusUpdate(rev.id, 'APPROVED')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                  )}
                  {rev.status !== 'REJECTED' && (
                    <button
                      disabled={updatingId === rev.id}
                      onClick={() => handleStatusUpdate(rev.id, 'REJECTED')}
                      className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  )}
                  <button
                    disabled={updatingId === rev.id}
                    onClick={() => handleDelete(rev.id)}
                    className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer transition disabled:opacity-50"
                    title="Delete review"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
