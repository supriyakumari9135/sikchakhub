import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Upload,
  Building2,
  MapPin,
  Mail,
  Phone,
  Globe,
  User,
  CheckCircle2,
  Clock,
  RefreshCw,
  Edit2,
  Trash2,
  Ban,
  ShieldAlert,
  Unlock,
  X,
  Search,
  Eye,
} from 'lucide-react';
import { apiUrl } from '../../config/api';

interface AdminBulkInstitutesManagerProps {
  token: string | null;
  onFeedbackToast?: (message: string, type?: 'success' | 'error') => void;
}

function getField(row: Record<string, any>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const match = keys.find((k) => k.trim().toLowerCase() === cand.toLowerCase());
    if (match && row[match] !== undefined && row[match] !== null) {
      return String(row[match]).trim();
    }
  }
  return '';
}

export const AdminBulkInstitutesManager: React.FC<AdminBulkInstitutesManagerProps> = ({
  token,
  onFeedbackToast,
}) => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const [uploading, setUploading] = useState(false);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(15);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Preview & Edit Modal state
  const [previewInst, setPreviewInst] = useState<any | null>(null);
  const [editingInst, setEditingInst] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    email: '',
    businessName: '',
    type: 'SCHOOL',
    location: '',
    address: '',
    contactPersonName: '',
    phone: '',
    website: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-bulk-institutes'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/v1/admin/bulk-institutes'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },
    enabled: Boolean(token),
  });

  const institutes: any[] = data?.institutes || [];
  const uniqueLocations = Array.from(
    new Set(institutes.map((i) => (i.location || '').trim()).filter(Boolean))
  ).sort();

  const filteredInstitutes = institutes.filter((inst) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (inst.businessName || '').toLowerCase().includes(q) ||
      (inst.email || '').toLowerCase().includes(q) ||
      (inst.phone || '').toLowerCase().includes(q) ||
      (inst.contactPersonName || '').toLowerCase().includes(q) ||
      (inst.location || '').toLowerCase().includes(q);
    const matchesLoc =
      locationFilter === 'ALL' ||
      (inst.location || '').trim().toLowerCase() === locationFilter.toLowerCase();
    const matchesType =
      typeFilter === 'ALL' ||
      (typeFilter === 'ACTIVE' && inst.isVerified && !inst.mustChangePassword && !inst.isBlocked) ||
      (typeFilter === 'PENDING' && (!inst.isVerified || inst.mustChangePassword) && !inst.isBlocked) ||
      (typeFilter === 'BLOCKED' && inst.isBlocked) ||
      (inst.type || 'SCHOOL') === typeFilter;
    return matchesSearch && matchesLoc && matchesType;
  });

  const visibleInstitutes = filteredInstitutes.slice(0, visibleCount);

  // Lazy loading via IntersectionObserver
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || visibleCount >= filteredInstitutes.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => prev + 15);
        }
      },
      { rootMargin: '150px' }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [visibleCount, filteredInstitutes.length]);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setLastSummary(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet, { defval: '' });

      const mapped = rawRows.map((row) => {
        const contact = getField(row, ['Contact Person Name', 'Person Name', 'Contact Name', 'Contact']);
        const personName = getField(row, ['Person Name']);
        const combinedContact =
          contact && personName && contact !== personName ? `${contact} ${personName}`.trim() : contact || personName;

        return {
          location: getField(row, ['Location', 'City']),
          businessName: getField(row, ['Business Name', 'Institution Name', 'Name']),
          address: getField(row, ['Address', 'Full Address']),
          email: getField(row, ['Email address', 'Email Address', 'Email', 'Gmail']),
          contactPersonName: combinedContact,
          phone: getField(row, ['Phone number', 'Phone Number', 'Phone', 'Mobile']),
          website: getField(row, ['Website', 'Website URL', 'URL']),
        };
      });

      const res = await fetch(apiUrl('/api/v1/admin/bulk-institutes'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ institutes: mapped }),
      });

      const result = await res.json();
      if (result.success) {
        setLastSummary(result.message);
        onFeedbackToast?.(result.message, 'success');
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-institutes'] });
        queryClient.invalidateQueries({ queryKey: ['admin-employers'] });
      } else {
        onFeedbackToast?.(result.message || 'Bulk upload failed.', 'error');
      }
    } catch (err: any) {
      onFeedbackToast?.(err?.message || 'Could not parse Excel file.', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const toggleSelect = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === visibleInstitutes.length && visibleInstitutes.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleInstitutes.map((i) => i.userId));
    }
  };

  const openEdit = (inst: any) => {
    setEditingInst(inst);
    setEditForm({
      email: inst.email || '',
      businessName: inst.businessName || '',
      type: inst.type || 'SCHOOL',
      location: inst.location || '',
      address: inst.address || '',
      contactPersonName: inst.contactPersonName || '',
      phone: inst.phone || '',
      website: inst.website || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInst) return;
    setSavingEdit(true);
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/bulk-institutes/${editingInst.userId}`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editForm),
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.('Institute updated successfully.', 'success');
        setEditingInst(null);
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-institutes'] });
      } else {
        onFeedbackToast?.(result.message || 'Update failed.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error updating institute.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleBlockAction = async (userId: string, action: 'BLOCK' | 'TEMP_BLOCK' | 'UNBLOCK') => {
    setBusyId(userId);
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/bulk-institutes/${userId}/block`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.(result.message, 'success');
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-institutes'] });
      } else {
        onFeedbackToast?.(result.message || 'Action failed.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error updating status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOne = async (userId: string, name: string) => {
    if (!window.confirm(`Delete "${name}" permanently?`)) return;
    setBusyId(userId);
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/bulk-institutes/${userId}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.('Institute deleted.', 'success');
        setSelectedIds((prev) => prev.filter((id) => id !== userId));
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-institutes'] });
      } else {
        onFeedbackToast?.(result.message || 'Delete failed.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error deleting institute.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Permanently delete ${selectedIds.length} selected institute(s)?`)) return;
    setBusyId('BULK');
    try {
      const res = await fetch(apiUrl('/api/v1/admin/bulk-institutes/bulk-delete'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userIds: selectedIds }),
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.(result.message, 'success');
        setSelectedIds([]);
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-institutes'] });
      } else {
        onFeedbackToast?.(result.message || 'Bulk delete failed.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error during bulk delete.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Upload Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-serif flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Bulk Add Institutes via Excel Sheet
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload <code className="font-semibold text-slate-700">.xlsx</code> / <code className="font-semibold text-slate-700">.xls</code> / <code className="font-semibold text-slate-700">.csv</code> with columns:{' '}
              <strong className="text-slate-700">
                Location, Business Name, Address, Email address, Contact Person Name, Phone number, Website
              </strong>
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold shadow-sm flex items-center gap-2 cursor-pointer transition disabled:opacity-60 shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Importing Excel...' : 'Upload Excel Sheet'}</span>
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Default 1st Login Password:</strong> <code className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-amber-200">Inst@123</code> — On first login in Job Poster portal, institutes verify OTP and set a new personal password.
          </span>
          {lastSummary && (
            <span className="font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
              {lastSummary}
            </span>
          )}
        </div>
      </div>

      {/* Imported Institutes Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 font-serif">
              Imported Institutes ({filteredInstitutes.length})
            </h4>
            <p className="text-[11px] text-slate-500">
              Showing {visibleInstitutes.length} of {filteredInstitutes.length} • Scroll down to lazy-load more
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, email, phone..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(15);
                }}
                className="text-xs pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white outline-none focus:border-sky-500 w-48"
              />
            </div>

            <select
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setVisibleCount(15);
              }}
              className="text-xs px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:border-sky-500"
            >
              <option value="ALL">All Locations</option>
              {uniqueLocations.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setVisibleCount(15);
              }}
              className="text-xs px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:border-sky-500"
            >
              <option value="ALL">All Types & Status</option>
              <option value="SCHOOL">School</option>
              <option value="COACHING_INSTITUTE">Coaching Institute</option>
              <option value="COLLEGE">College</option>
              <option value="UNIVERSITY">University</option>
              <option value="EDTECH">EdTech</option>
              <option value="ACTIVE">Status: Active</option>
              <option value="PENDING">Status: Pending OTP/Password</option>
              <option value="BLOCKED">Status: Blocked</option>
            </select>

            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={busyId === 'BULK'}
                onClick={handleBulkDelete}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Bulk Delete ({selectedIds.length})</span>
              </button>
            )}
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
          <div className="py-10 text-center text-xs text-slate-400">Loading imported institutes...</div>
        ) : institutes.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">No institutes imported yet</p>
            <p className="text-[11px] text-slate-400">Upload an Excel sheet above to add multiple institutes at once.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider text-[10px] border-y border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === visibleInstitutes.length && visibleInstitutes.length > 0}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3">Business Name</th>
                  <th className="py-2.5 px-3">Location & Address</th>
                  <th className="py-2.5 px-3">Email & Contact</th>
                  <th className="py-2.5 px-3">Website</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleInstitutes.map((inst) => (
                  <tr key={inst.userId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(inst.userId)}
                        onChange={() => toggleSelect(inst.userId)}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 font-bold text-slate-900">{inst.businessName}</td>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-slate-800 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-orange-500" />
                        {inst.location || '—'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate max-w-[180px]">{inst.address}</p>
                    </td>
                    <td className="py-3 px-3 space-y-0.5">
                      <p className="font-semibold text-slate-800 flex items-center gap-1">
                        <Mail className="w-3 h-3 text-sky-500" />
                        {inst.email}
                      </p>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1">
                        <User className="w-3 h-3 text-slate-400" />
                        {inst.contactPersonName} • <Phone className="w-3 h-3 text-slate-400" /> {inst.phone || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      {inst.website ? (
                        <a
                          href={inst.website.startsWith('http') ? inst.website : `https://${inst.website}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-600 hover:underline flex items-center gap-1 text-[11px] font-semibold"
                        >
                          <Globe className="w-3 h-3" />
                          <span className="truncate max-w-[120px]">{inst.website}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {inst.isBlocked ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          <Ban className="w-3 h-3" />
                          {inst.accountStatus === 'SUSPENDED' ? 'Temp Blocked' : 'Blocked'}
                        </span>
                      ) : inst.isVerified && !inst.mustChangePassword ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3" />
                          {!inst.isVerified ? 'Awaiting 1st Login & OTP' : 'Awaiting New Password'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewInst(inst)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          title="Preview Full Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(inst)}
                          className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 cursor-pointer"
                          title="Edit Institute"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {inst.isBlocked ? (
                          <button
                            type="button"
                            disabled={busyId === inst.userId}
                            onClick={() => handleBlockAction(inst.userId, 'UNBLOCK')}
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                            title="Unblock Institute"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busyId === inst.userId}
                              onClick={() => handleBlockAction(inst.userId, 'TEMP_BLOCK')}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                              title="Temporary Block"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === inst.userId}
                              onClick={() => handleBlockAction(inst.userId, 'BLOCK')}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title="Block Permanently"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busyId === inst.userId}
                          onClick={() => handleDeleteOne(inst.userId, inst.businessName)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 cursor-pointer"
                          title="Delete Institute"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Lazy Load Sentinel */}
            {visibleCount < filteredInstitutes.length && (
              <div ref={loadMoreRef} className="py-4 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                <span>Loading more institutes ({visibleInstitutes.length} of {filteredInstitutes.length})...</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview Institute Modal */}
      {previewInst && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <h4 className="text-sm font-bold text-slate-900 font-serif">Institute Full Details</h4>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInst(null)}
                className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Business Name</p>
                  <p className="font-bold text-slate-900 mt-0.5">{previewInst.businessName || '—'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Institute Type</p>
                  <p className="font-bold text-slate-900 mt-0.5">{previewInst.type || 'SCHOOL'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Email / Gmail</p>
                  <p className="font-bold text-sky-700 mt-0.5 break-all">{previewInst.email || '—'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Contact Person</p>
                  <p className="font-bold text-slate-900 mt-0.5">{previewInst.contactPersonName || '—'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Phone Number</p>
                  <p className="font-bold text-slate-900 mt-0.5">{previewInst.phone || '—'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Location</p>
                  <p className="font-bold text-slate-900 mt-0.5">{previewInst.location || '—'}</p>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[10px] font-bold text-slate-400 uppercase">Full Address</p>
                <p className="font-semibold text-slate-800 mt-0.5">{previewInst.address || '—'}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[10px] font-bold text-slate-400 uppercase">Website</p>
                <p className="font-semibold text-sky-600 mt-0.5 break-all">{previewInst.website || '—'}</p>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const inst = previewInst;
                    setPreviewInst(null);
                    openEdit(inst);
                  }}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Details</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInst(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Institute Modal */}
      {editingInst && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 font-serif">Edit Institute</h4>
              <button
                type="button"
                onClick={() => setEditingInst(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-4 space-y-3 text-xs max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Email / Gmail Address *</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Business Name *</label>
                  <input
                    type="text"
                    required
                    value={editForm.businessName}
                    onChange={(e) => setEditForm({ ...editForm, businessName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Institute Type</label>
                  <select
                    value={editForm.type}
                    onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500 bg-white"
                  >
                    <option value="SCHOOL">School</option>
                    <option value="COACHING_INSTITUTE">Coaching Institute</option>
                    <option value="COLLEGE">College</option>
                    <option value="UNIVERSITY">University</option>
                    <option value="EDTECH">EdTech</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={editForm.location}
                    onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Contact Person Name</label>
                <input
                  type="text"
                  value={editForm.contactPersonName}
                  onChange={(e) => setEditForm({ ...editForm, contactPersonName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Website</label>
                <input
                  type="text"
                  value={editForm.website}
                  onChange={(e) => setEditForm({ ...editForm, website: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-sky-500"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingInst(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
