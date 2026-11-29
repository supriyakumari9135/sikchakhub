import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Upload,
  Users,
  MapPin,
  Mail,
  Phone,
  GraduationCap,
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

interface AdminBulkTeachersManagerProps {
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

export const AdminBulkTeachersManager: React.FC<AdminBulkTeachersManagerProps> = ({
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
  const [previewTeacher, setPreviewTeacher] = useState<any | null>(null);
  const [editingTeacher, setEditingTeacher] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    email: '',
    name: '',
    phone: '',
    currentLocation: '',
    preferredLocations: '',
    subjectKeyskills: '',
    totalExperience: '',
    currCompanyName: '',
    currCompanyDesignation: '',
    roleTitle: '',
    currentSalary: '',
    noticePeriod: '',
    ugDegree: '',
    ugSpecialization: '',
    ugUniversity: '',
    ugGraduationYear: '',
    pgDegree: '',
    pgSpecialization: '',
    pgUniversity: '',
    pgGraduationYear: '',
    doctorateDegree: '',
    doctorateSpecialization: '',
    doctorateUniversity: '',
    doctorateGraduationYear: '',
    gender: '',
    maritalStatus: '',
    homeTown: '',
    pinCode: '',
    dateOfBirth: '',
    permanentAddress: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-bulk-teachers'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/v1/admin/bulk-teachers'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },
    enabled: Boolean(token),
  });

  const teachers: any[] = data?.teachers || [];
  const uniqueLocations = Array.from(
    new Set(teachers.map((t) => (t.currentLocation || '').trim()).filter(Boolean))
  ).sort();

  const filteredTeachers = teachers.filter((t) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (t.name || '').toLowerCase().includes(q) ||
      (t.email || '').toLowerCase().includes(q) ||
      (t.phone || '').toLowerCase().includes(q) ||
      (t.subjectKeyskills || '').toLowerCase().includes(q) ||
      (t.currentLocation || '').toLowerCase().includes(q);
    const matchesLoc =
      locationFilter === 'ALL' ||
      (t.currentLocation || '').trim().toLowerCase() === locationFilter.toLowerCase();
    const matchesType =
      typeFilter === 'ALL' ||
      (typeFilter === 'ACTIVE' && t.isVerified && !t.mustChangePassword && !t.isBlocked) ||
      (typeFilter === 'PENDING' && (!t.isVerified || t.mustChangePassword) && !t.isBlocked) ||
      (typeFilter === 'BLOCKED' && t.isBlocked);
    return matchesSearch && matchesLoc && matchesType;
  });

  const visibleTeachers = filteredTeachers.slice(0, visibleCount);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || visibleCount >= filteredTeachers.length) return;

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
  }, [visibleCount, filteredTeachers.length]);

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

      const mapped = rawRows.map((row) => ({
        name: getField(row, ['Name', 'Full Name']),
        email: getField(row, ['Email ID', 'Email', 'Email Address']),
        phone: getField(row, ['Phone Number', 'Phone number', 'Phone', 'Mobile']),
        subjectKeyskills: getField(row, ['Subject/Designation/Keyskills', 'Subject', 'Keyskills']),
        currentLocation: getField(row, ['Current Location', 'Location', 'City']),
        preferredLocations: getField(row, ['Preferred Locations', 'Preferred Location']),
        totalExperience: getField(row, ['Total Experience', 'Experience']),
        currCompanyName: getField(row, ['Curr. Company name', 'Current Company name', 'Company name']),
        currCompanyDesignation: getField(row, ['Curr. Company Designation', 'Current Company Designation', 'Designation']),
        roleTitle: getField(row, ['Role']),
        currentSalary: getField(row, ['Current Salary', 'Salary']),
        noticePeriod: getField(row, ['Notice period/ Availability to join', 'Notice period', 'Availability to join']),
        ugDegree: getField(row, ['Under Graduation degree', 'UG Degree']),
        ugSpecialization: getField(row, ['UG Specialization']),
        ugUniversity: getField(row, ['UG University/institute Name', 'UG University']),
        ugGraduationYear: getField(row, ['UG Graduation year']),
        pgDegree: getField(row, ['Post graduation degree', 'PG Degree']),
        pgSpecialization: getField(row, ['PG specialization', 'PG Specialization']),
        pgUniversity: getField(row, ['PG university/institute name', 'PG University']),
        pgGraduationYear: getField(row, ['PG graduation year']),
        doctorateDegree: getField(row, ['Doctorate degree']),
        doctorateSpecialization: getField(row, ['Doctorate specialization']),
        doctorateUniversity: getField(row, ['Doctorate university/institute name']),
        doctorateGraduationYear: getField(row, ['Doctorate graduation year']),
        gender: getField(row, ['Gender']),
        maritalStatus: getField(row, ['Marital Status']),
        homeTown: getField(row, ['Home Town/City', 'Home Town']),
        pinCode: getField(row, ['Pin Code', 'Pincode']),
        dateOfBirth: getField(row, ['Date of Birth', 'DOB']),
        permanentAddress: getField(row, ['Permanent Address', 'Address']),
      }));

      const res = await fetch(apiUrl('/api/v1/admin/bulk-teachers'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ teachers: mapped }),
      });

      const result = await res.json();
      if (result.success) {
        setLastSummary(result.message);
        onFeedbackToast?.(result.message, 'success');
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-teachers'] });
        queryClient.invalidateQueries({ queryKey: ['admin-teachers'] });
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
    if (selectedIds.length === visibleTeachers.length && visibleTeachers.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleTeachers.map((t) => t.userId));
    }
  };

  const openEdit = (t: any) => {
    setEditingTeacher(t);
    setEditForm({
      email: t.email || '',
      name: t.name || '',
      phone: t.phone || '',
      currentLocation: t.currentLocation || '',
      preferredLocations: t.preferredLocations || '',
      subjectKeyskills: t.subjectKeyskills || '',
      totalExperience: String(t.totalExperience ?? 0),
      currCompanyName: t.currCompanyName || '',
      currCompanyDesignation: t.currCompanyDesignation || '',
      roleTitle: t.roleTitle || '',
      currentSalary: String(t.currentSalary ?? ''),
      noticePeriod: t.noticePeriod || '',
      ugDegree: t.ugDegree || '',
      ugSpecialization: t.ugSpecialization || '',
      ugUniversity: t.ugUniversity || '',
      ugGraduationYear: t.ugGraduationYear || '',
      pgDegree: t.pgDegree || '',
      pgSpecialization: t.pgSpecialization || '',
      pgUniversity: t.pgUniversity || '',
      pgGraduationYear: t.pgGraduationYear || '',
      doctorateDegree: t.doctorateDegree || '',
      doctorateSpecialization: t.doctorateSpecialization || '',
      doctorateUniversity: t.doctorateUniversity || '',
      doctorateGraduationYear: t.doctorateGraduationYear || '',
      gender: t.gender || '',
      maritalStatus: t.maritalStatus || '',
      homeTown: t.homeTown || '',
      pinCode: t.pinCode || '',
      dateOfBirth: t.dateOfBirth || '',
      permanentAddress: t.permanentAddress || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher) return;
    setSavingEdit(true);
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/bulk-teachers/${editingTeacher.userId}`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editForm),
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.('Teacher updated successfully.', 'success');
        setEditingTeacher(null);
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-teachers'] });
      } else {
        onFeedbackToast?.(result.message || 'Update failed.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error updating teacher.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleBlockAction = async (userId: string, action: 'BLOCK' | 'TEMP_BLOCK' | 'UNBLOCK') => {
    setBusyId(userId);
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/bulk-teachers/${userId}/block`), {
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
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-teachers'] });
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
      const res = await fetch(apiUrl(`/api/v1/admin/bulk-teachers/${userId}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await res.json();
      if (result.success) {
        onFeedbackToast?.('Teacher deleted.', 'success');
        setSelectedIds((prev) => prev.filter((id) => id !== userId));
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-teachers'] });
      } else {
        onFeedbackToast?.(result.message || 'Delete failed.', 'error');
      }
    } catch {
      onFeedbackToast?.('Network error deleting teacher.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Permanently delete ${selectedIds.length} selected teacher(s)?`)) return;
    setBusyId('BULK');
    try {
      const res = await fetch(apiUrl('/api/v1/admin/bulk-teachers/bulk-delete'), {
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
        queryClient.invalidateQueries({ queryKey: ['admin-bulk-teachers'] });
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
              <FileSpreadsheet className="w-4 h-4 text-orange-500" />
              Bulk Add Teachers / Job Seekers via Excel Sheet
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload <code className="font-semibold text-slate-700">.xlsx</code> / <code className="font-semibold text-slate-700">.xls</code> / <code className="font-semibold text-slate-700">.csv</code> with columns:{' '}
              <strong className="text-slate-700">
                Name, Email ID, Phone Number, Subject/Designation/Keyskills, Current Location, Preferred Locations, Total Experience, UG/PG/Doctorate Details, etc.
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
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold shadow-sm flex items-center gap-2 cursor-pointer transition disabled:opacity-60 shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Importing Excel...' : 'Upload Teacher Excel'}</span>
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-orange-50/80 border border-orange-200 text-xs text-orange-950 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Default 1st Login Password:</strong> <code className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-orange-200">Tech@123</code> — On first login in Job Seeker portal, teachers verify Gmail OTP, set a new password, and enter the Job Seeker home page to apply.
          </span>
          {lastSummary && (
            <span className="font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
              {lastSummary}
            </span>
          )}
        </div>
      </div>

      {/* Imported Teachers Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 font-serif">
              Imported Teachers ({filteredTeachers.length})
            </h4>
            <p className="text-[11px] text-slate-500">
              Showing {visibleTeachers.length} of {filteredTeachers.length} • Scroll down to lazy-load more
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, email, subject..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(15);
                }}
                className="text-xs pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white outline-none focus:border-orange-500 w-48"
              />
            </div>

            <select
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setVisibleCount(15);
              }}
              className="text-xs px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:border-orange-500"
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
              className="text-xs px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:border-orange-500"
            >
              <option value="ALL">All Statuses</option>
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
          <div className="py-10 text-center text-xs text-slate-400">Loading imported teachers...</div>
        ) : teachers.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">No teachers imported yet</p>
            <p className="text-[11px] text-slate-400">Upload an Excel sheet above to add multiple teachers at once.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider text-[10px] border-y border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === visibleTeachers.length && visibleTeachers.length > 0}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3">Teacher Name</th>
                  <th className="py-2.5 px-3">Email & Phone</th>
                  <th className="py-2.5 px-3">Subject / Exp / Company</th>
                  <th className="py-2.5 px-3">Location & Qualification</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTeachers.map((t) => (
                  <tr key={t.userId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(t.userId)}
                        onChange={() => toggleSelect(t.userId)}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-bold text-slate-900">{t.name}</p>
                      <p className="text-[11px] text-slate-500">{t.roleTitle || t.currCompanyDesignation || 'Educator'}</p>
                    </td>
                    <td className="py-3 px-3 space-y-0.5">
                      <p className="font-semibold text-slate-800 flex items-center gap-1">
                        <Mail className="w-3 h-3 text-sky-500" />
                        {t.email}
                      </p>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Phone className="w-3 h-3 text-slate-400" />
                        {t.phone || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-3 space-y-0.5">
                      <p className="font-semibold text-slate-800 truncate max-w-[180px]">
                        {t.subjectKeyskills || '—'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {t.totalExperience} Yrs {t.currCompanyName ? `• ${t.currCompanyName}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3 space-y-0.5">
                      <p className="font-semibold text-slate-800 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-orange-500" />
                        {t.currentLocation || '—'}
                      </p>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate max-w-[160px]">
                        <GraduationCap className="w-3 h-3 text-slate-400 shrink-0" />
                        {t.pgDegree || t.ugDegree || t.doctorateDegree || 'Graduate'}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      {t.isBlocked ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          <Ban className="w-3 h-3" />
                          {t.accountStatus === 'SUSPENDED' ? 'Temp Blocked' : 'Blocked'}
                        </span>
                      ) : t.isVerified && !t.mustChangePassword ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3" />
                          {!t.isVerified ? 'Awaiting 1st Login & OTP' : 'Awaiting New Password'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewTeacher(t)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          title="Preview Full Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 cursor-pointer"
                          title="Edit Teacher"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {t.isBlocked ? (
                          <button
                            type="button"
                            disabled={busyId === t.userId}
                            onClick={() => handleBlockAction(t.userId, 'UNBLOCK')}
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                            title="Unblock Teacher"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busyId === t.userId}
                              onClick={() => handleBlockAction(t.userId, 'TEMP_BLOCK')}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                              title="Temporary Block"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === t.userId}
                              onClick={() => handleBlockAction(t.userId, 'BLOCK')}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title="Block Permanently"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busyId === t.userId}
                          onClick={() => handleDeleteOne(t.userId, t.name)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 cursor-pointer"
                          title="Delete Teacher"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {visibleCount < filteredTeachers.length && (
              <div ref={loadMoreRef} className="py-4 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                <div className="w-4 h-4 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
                <span>Loading more teachers ({visibleTeachers.length} of {filteredTeachers.length})...</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview Teacher Modal */}
      {previewTeacher && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-orange-500" />
                <h4 className="text-sm font-bold text-slate-900 font-serif">Teacher Full Profile Details</h4>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTeacher(null)}
                className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs max-h-[78vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  ['Name', previewTeacher.name],
                  ['Email ID', previewTeacher.email],
                  ['Phone Number', previewTeacher.phone],
                  ['Subject / Keyskills', previewTeacher.subjectKeyskills],
                  ['Current Location', previewTeacher.currentLocation],
                  ['Preferred Locations', previewTeacher.preferredLocations],
                  ['Total Experience', `${previewTeacher.totalExperience ?? 0} Years`],
                  ['Curr. Company Name', previewTeacher.currCompanyName],
                  ['Curr. Company Designation', previewTeacher.currCompanyDesignation],
                  ['Role', previewTeacher.roleTitle],
                  ['Current Salary', previewTeacher.currentSalary],
                  ['Notice Period / Availability', previewTeacher.noticePeriod],
                  ['UG Degree', previewTeacher.ugDegree],
                  ['UG Specialization', previewTeacher.ugSpecialization],
                  ['UG University / Institute', previewTeacher.ugUniversity],
                  ['UG Graduation Year', previewTeacher.ugGraduationYear],
                  ['PG Degree', previewTeacher.pgDegree],
                  ['PG Specialization', previewTeacher.pgSpecialization],
                  ['PG University / Institute', previewTeacher.pgUniversity],
                  ['PG Graduation Year', previewTeacher.pgGraduationYear],
                  ['Doctorate Degree', previewTeacher.doctorateDegree],
                  ['Doctorate Specialization', previewTeacher.doctorateSpecialization],
                  ['Doctorate University', previewTeacher.doctorateUniversity],
                  ['Doctorate Year', previewTeacher.doctorateGraduationYear],
                  ['Gender', previewTeacher.gender],
                  ['Marital Status', previewTeacher.maritalStatus],
                  ['Home Town / City', previewTeacher.homeTown],
                  ['Pin Code', previewTeacher.pinCode],
                  ['Date of Birth', previewTeacher.dateOfBirth],
                ].map(([label, val]) => (
                  <div key={String(label)} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">{label}</p>
                    <p className="font-semibold text-slate-800 mt-0.5 break-words">{val || '—'}</p>
                  </div>
                ))}
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[10px] font-bold text-slate-400 uppercase">Permanent Address</p>
                <p className="font-semibold text-slate-800 mt-0.5">{previewTeacher.permanentAddress || '—'}</p>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const t = previewTeacher;
                    setPreviewTeacher(null);
                    openEdit(t);
                  }}
                  className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit All Details</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTeacher(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Teacher Modal (All Fields) */}
      {editingTeacher && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 font-serif">Edit Teacher (All Information)</h4>
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-4 space-y-3 text-xs max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Email / Gmail Address *</label>
                  <input type="email" required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Name *</label>
                  <input type="text" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phone Number</label>
                  <input type="text" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Subject / Designation / Keyskills</label>
                  <input type="text" value={editForm.subjectKeyskills} onChange={(e) => setEditForm({ ...editForm, subjectKeyskills: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Current Location</label>
                  <input type="text" value={editForm.currentLocation} onChange={(e) => setEditForm({ ...editForm, currentLocation: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Preferred Locations</label>
                  <input type="text" value={editForm.preferredLocations} onChange={(e) => setEditForm({ ...editForm, preferredLocations: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Total Experience (Yrs)</label>
                  <input type="number" value={editForm.totalExperience} onChange={(e) => setEditForm({ ...editForm, totalExperience: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Current Salary (LPA)</label>
                  <input type="text" value={editForm.currentSalary} onChange={(e) => setEditForm({ ...editForm, currentSalary: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Curr. Company Name</label>
                  <input type="text" value={editForm.currCompanyName} onChange={(e) => setEditForm({ ...editForm, currCompanyName: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Curr. Company Designation</label>
                  <input type="text" value={editForm.currCompanyDesignation} onChange={(e) => setEditForm({ ...editForm, currCompanyDesignation: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Role</label>
                  <input type="text" value={editForm.roleTitle} onChange={(e) => setEditForm({ ...editForm, roleTitle: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Notice Period / Availability</label>
                  <input type="text" value={editForm.noticePeriod} onChange={(e) => setEditForm({ ...editForm, noticePeriod: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Under Graduation Degree</label>
                  <input type="text" value={editForm.ugDegree} onChange={(e) => setEditForm({ ...editForm, ugDegree: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">UG Specialization</label>
                  <input type="text" value={editForm.ugSpecialization} onChange={(e) => setEditForm({ ...editForm, ugSpecialization: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">UG University / Institute</label>
                  <input type="text" value={editForm.ugUniversity} onChange={(e) => setEditForm({ ...editForm, ugUniversity: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">UG Graduation Year</label>
                  <input type="text" value={editForm.ugGraduationYear} onChange={(e) => setEditForm({ ...editForm, ugGraduationYear: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Post Graduation Degree</label>
                  <input type="text" value={editForm.pgDegree} onChange={(e) => setEditForm({ ...editForm, pgDegree: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">PG Specialization</label>
                  <input type="text" value={editForm.pgSpecialization} onChange={(e) => setEditForm({ ...editForm, pgSpecialization: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">PG University / Institute</label>
                  <input type="text" value={editForm.pgUniversity} onChange={(e) => setEditForm({ ...editForm, pgUniversity: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">PG Graduation Year</label>
                  <input type="text" value={editForm.pgGraduationYear} onChange={(e) => setEditForm({ ...editForm, pgGraduationYear: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Doctorate Degree</label>
                  <input type="text" value={editForm.doctorateDegree} onChange={(e) => setEditForm({ ...editForm, doctorateDegree: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Doctorate Specialization</label>
                  <input type="text" value={editForm.doctorateSpecialization} onChange={(e) => setEditForm({ ...editForm, doctorateSpecialization: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Doctorate University</label>
                  <input type="text" value={editForm.doctorateUniversity} onChange={(e) => setEditForm({ ...editForm, doctorateUniversity: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Doctorate Graduation Year</label>
                  <input type="text" value={editForm.doctorateGraduationYear} onChange={(e) => setEditForm({ ...editForm, doctorateGraduationYear: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Gender</label>
                  <input type="text" value={editForm.gender} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Marital Status</label>
                  <input type="text" value={editForm.maritalStatus} onChange={(e) => setEditForm({ ...editForm, maritalStatus: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Home Town / City</label>
                  <input type="text" value={editForm.homeTown} onChange={(e) => setEditForm({ ...editForm, homeTown: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Pin Code</label>
                  <input type="text" value={editForm.pinCode} onChange={(e) => setEditForm({ ...editForm, pinCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date of Birth</label>
                  <input type="text" value={editForm.dateOfBirth} onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Permanent Address</label>
                  <input type="text" value={editForm.permanentAddress} onChange={(e) => setEditForm({ ...editForm, permanentAddress: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-orange-500" />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTeacher(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer disabled:opacity-60"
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
