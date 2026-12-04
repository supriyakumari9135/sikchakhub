import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MessageCircle,
  RefreshCw,
  Search,
  RotateCcw,
  CheckCircle2,
  Clock,
  AlertCircle,
  Send,
} from 'lucide-react';
import { apiUrl } from '../../config/api';

interface AdminWhatsAppMonitorProps {
  token: string | null;
  onFeedbackToast?: (message: string, type?: 'success' | 'error') => void;
}

export const AdminWhatsAppMonitor: React.FC<AdminWhatsAppMonitorProps> = ({
  token,
  onFeedbackToast,
}) => {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [eventFilter, setEventFilter] = useState('ALL');
  const [recipientFilter, setRecipientFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-whatsapp-logs', statusFilter, eventFilter, recipientFilter, dateFrom, dateTo],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (eventFilter !== 'ALL') params.set('eventType', eventFilter);
      if (recipientFilter.trim()) params.set('recipient', recipientFilter.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(apiUrl(`/api/v1/whatsapp/admin/notifications?${params.toString()}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },
    enabled: Boolean(token),
  });

  const stats = data?.stats || {
    total: 0,
    pending: 0,
    processing: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    retrying: 0,
  };
  const notifications: any[] = data?.notifications || [];

  const handleManualRetry = async (id: string) => {
    setRetryingId(id);
    try {
      const res = await fetch(apiUrl(`/api/v1/whatsapp/admin/notifications/${id}/retry`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.(result.message || 'Retry dispatched.', 'success');
        queryClient.invalidateQueries({ queryKey: ['admin-whatsapp-logs'] });
      } else {
        onFeedbackToast?.(result.message || 'Retry failed.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error retrying WhatsApp message.', 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const badgeClass = (status: string) => {
    switch (status) {
      case 'DELIVERED':
      case 'READ':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'SENT':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'FAILED':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'RETRYING':
      case 'PROCESSING':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          { label: 'Total', val: stats.total, cls: 'bg-white border-slate-200 text-slate-900' },
          { label: 'Pending', val: stats.pending, cls: 'bg-slate-50 border-slate-200 text-slate-700' },
          { label: 'Processing', val: stats.processing, cls: 'bg-amber-50/70 border-amber-200 text-amber-800' },
          { label: 'Sent', val: stats.sent, cls: 'bg-sky-50/70 border-sky-200 text-sky-800' },
          { label: 'Delivered', val: stats.delivered, cls: 'bg-emerald-50/70 border-emerald-200 text-emerald-800' },
          { label: 'Read', val: stats.read, cls: 'bg-teal-50/70 border-teal-200 text-teal-800' },
          { label: 'Retrying', val: stats.retrying, cls: 'bg-orange-50/70 border-orange-200 text-orange-800' },
          { label: 'Failed', val: stats.failed, cls: 'bg-rose-50/70 border-rose-200 text-rose-800' },
        ].map((k) => (
          <div key={k.label} className={`p-3 rounded-2xl border shadow-2xs ${k.cls}`}>
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">{k.label}</p>
            <p className="text-xl font-black mt-0.5">{k.val}</p>
          </div>
        ))}
      </div>

      {/* Filters & Logs Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-serif flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              GreenTick WhatsApp Notification Monitor
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Persistent delivery queue, webhook status tracking, and manual retry for failed notifications.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Recipient phone or name..."
                value={recipientFilter}
                onChange={(e) => setRecipientFilter(e.target.value)}
                className="text-xs pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white outline-none focus:border-emerald-500 w-44"
              />
            </div>

            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none"
            >
              <option value="ALL">All Events</option>
              <option value="REGISTRATION_SUCCESS">Registration</option>
              <option value="CANDIDATE_SHORTLISTED">Shortlisting</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">PENDING</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="SENT">SENT</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="READ">READ</option>
              <option value="RETRYING">RETRYING</option>
              <option value="FAILED">FAILED</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
              title="From date"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="text-xs px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
              title="To date"
            />

            <button
              type="button"
              onClick={() => refetch()}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-xs text-slate-400">Loading WhatsApp logs...</div>
        ) : notifications.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Send className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">No WhatsApp notifications recorded yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider text-[10px] border-y border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Event & Template</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Provider ID / WAMID</th>
                  <th className="py-2.5 px-3">Retries & Error</th>
                  <th className="py-2.5 px-3">Created / Sent</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <p className="font-bold text-slate-900">{n.recipientName || 'Member'}</p>
                      <p className="text-[11px] font-mono text-slate-500">{n.recipientPhone}</p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-slate-800">{n.eventType}</p>
                      <p className="text-[11px] font-mono text-slate-500">{n.templateName}</p>
                    </td>
                    <td className="py-3 px-3">
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${badgeClass(n.status)}`}>
                        {n.status === 'DELIVERED' || n.status === 'READ' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : n.status === 'FAILED' ? (
                          <AlertCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {n.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[10px] text-slate-500">
                      <p>{n.providerMessageId || '—'}</p>
                      {n.wamid && <p className="truncate max-w-[140px]">{n.wamid}</p>}
                    </td>
                    <td className="py-3 px-3">
                      <p className="text-[11px] font-semibold">
                        {n.retryCount || 0} / {n.maxRetries || 4}
                      </p>
                      {n.sanitizedError && (
                        <p className="text-[10px] text-rose-600 max-w-[200px] truncate" title={n.sanitizedError}>
                          {n.sanitizedError}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-[11px] text-slate-500">
                      <p>{new Date(n.createdAt).toLocaleString()}</p>
                      {n.sentAt && <p className="text-emerald-700">Sent: {new Date(n.sentAt).toLocaleTimeString()}</p>}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {['FAILED', 'RETRYING'].includes(n.status) ? (
                        <button
                          type="button"
                          disabled={retryingId === n.id}
                          onClick={() => handleManualRetry(n.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{retryingId === n.id ? '...' : 'Retry'}</span>
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
