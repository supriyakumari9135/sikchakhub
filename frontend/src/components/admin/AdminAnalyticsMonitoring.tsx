import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  UserCheck,
  Repeat,
  UserPlus,
  Activity,
  Eye,
  Clock,
  TrendingDown,
  TrendingUp,
  Percent,
  Globe,
  Monitor,
  Smartphone,
  Tablet,
  Search,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldAlert,
  ShieldCheck,
  X,
  Info,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Filter,
  Briefcase,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { apiUrl } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { exportAnalyticsCSV, exportAnalyticsExcel, exportAnalyticsPDF } from '../../utils/analyticsExport';

export type AnalyticsViewType =
  | 'VISITOR_ANALYTICS'
  | 'USER_ACTIVITY'
  | 'VISITOR_HISTORY'
  | 'REGISTRATION_ANALYTICS'
  | 'TRAFFIC_SOURCES'
  | 'PAGE_PERFORMANCE'
  | 'LOGIN_HISTORY'
  | 'SYSTEM_AUDIT_LOGS';

const DATE_PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'last_90_days', label: 'Last 90 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'custom', label: 'Custom Range' },
];

const CHART_COLORS = ['#2563eb', '#f97316', '#0ea5e9', '#10b981', '#8b5cf6', '#64748b'];

function formatDuration(sec?: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function formatDateTime(val?: string | Date | null): string {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

const MetricTooltip: React.FC<{ text: string }> = ({ text }) => (
  <span className="group relative inline-flex items-center ml-1 cursor-help">
    <Info className="w-3.5 h-3.5 text-slate-400 hover:text-blue-600" />
    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-52 p-2 rounded-lg bg-slate-900 text-white text-[10px] font-normal leading-snug shadow-lg z-40">
      {text}
    </span>
  </span>
);

const Sparkline: React.FC<{ data: number[]; color: string }> = ({ data, color }) => {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const span = Math.max(1, max - min);
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * 64;
      const y = 20 - ((v - min) / span) * 16;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width="64" height="22" className="overflow-visible shrink-0">
      <polyline fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={pts} />
    </svg>
  );
};

const SkeletonCards: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="bg-white border border-slate-200 rounded-2xl p-4 animate-pulse space-y-3">
        <div className="h-3 w-24 bg-slate-200 rounded" />
        <div className="h-7 w-20 bg-slate-200 rounded" />
        <div className="h-3 w-32 bg-slate-100 rounded" />
      </div>
    ))}
  </div>
);

export const AdminAnalyticsMonitoring: React.FC<{ activeView: AnalyticsViewType }> = ({ activeView }) => {
  const { token } = useAuth();
  const [preset, setPreset] = useState('last_30_days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [deviceFilter, setDeviceFilter] = useState('ALL');
  const [trafficFilter, setTrafficFilter] = useState('ALL');
  const [visitorTypeFilter, setVisitorTypeFilter] = useState('ALL');
  const [regStatusFilter, setRegStatusFilter] = useState('ALL');
  const [loginResultFilter, setLoginResultFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [locationFilter, setLocationFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selectedVisitorId, setSelectedVisitorId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Reset pagination & search whenever switching between analytics tabs so tables never land on empty pages
  useEffect(() => {
    setPage(1);
    setSearch('');
  }, [activeView]);

  const buildQs = (extra: Record<string, any> = {}) => {
    const params = new URLSearchParams({
      preset,
      granularity,
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(roleFilter !== 'ALL' ? { role: roleFilter } : {}),
      ...(deviceFilter !== 'ALL' ? { deviceType: deviceFilter } : {}),
      ...(trafficFilter !== 'ALL' ? { trafficSource: trafficFilter } : {}),
      ...(visitorTypeFilter !== 'ALL' ? { visitorType: visitorTypeFilter } : {}),
      ...(regStatusFilter !== 'ALL' ? { registrationStatus: regStatusFilter } : {}),
      ...(loginResultFilter !== 'ALL' ? { loginResult: loginResultFilter } : {}),
      ...(actionFilter !== 'ALL' ? { actionType: actionFilter } : {}),
      ...(locationFilter.trim() ? { location: locationFilter.trim() } : {}),
      page: String(page),
      limit: '20',
      ...extra,
    });
    return params.toString();
  };

  const fetchAnalytics = async (path: string) => {
    const res = await fetch(apiUrl(`/api/v1/analytics/admin/${path}`), {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || 'Failed to load analytics data');
    }
    return json.data;
  };

  const needsOverview =
    activeView === 'VISITOR_ANALYTICS' ||
    activeView === 'TRAFFIC_SOURCES' ||
    activeView === 'PAGE_PERFORMANCE';

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview', preset, startDate, endDate, granularity, deviceFilter, trafficFilter],
    queryFn: () => fetchAnalytics(`overview?${buildQs()}`),
    enabled: Boolean(token) && needsOverview,
  });

  const engagementQuery = useQuery({
    queryKey: ['analytics-engagement', preset, startDate, endDate],
    queryFn: () => fetchAnalytics(`engagement?${buildQs()}`),
    enabled: Boolean(token) && (activeView === 'VISITOR_ANALYTICS' || activeView === 'PAGE_PERFORMANCE'),
  });

  const visitorsQuery = useQuery({
    queryKey: [
      'analytics-visitors',
      preset,
      startDate,
      endDate,
      search,
      visitorTypeFilter,
      deviceFilter,
      trafficFilter,
      regStatusFilter,
      locationFilter,
      page,
    ],
    queryFn: () => fetchAnalytics(`visitors?${buildQs()}`),
    enabled: Boolean(token) && activeView === 'VISITOR_HISTORY',
  });

  const visitorDetailQuery = useQuery({
    queryKey: ['analytics-visitor-detail', selectedVisitorId],
    queryFn: () => fetchAnalytics(`visitors/${selectedVisitorId}`),
    enabled: Boolean(token) && Boolean(selectedVisitorId),
  });

  const usersActivityQuery = useQuery({
    queryKey: ['analytics-users', search, roleFilter, page],
    queryFn: () => fetchAnalytics(`users?${buildQs()}`),
    enabled: Boolean(token) && activeView === 'USER_ACTIVITY',
  });

  const userDetailQuery = useQuery({
    queryKey: ['analytics-user-detail', selectedUserId],
    queryFn: () => fetchAnalytics(`users/${selectedUserId}`),
    enabled: Boolean(token) && Boolean(selectedUserId),
  });

  const regQuery = useQuery({
    queryKey: ['analytics-registrations', preset, startDate, endDate, granularity],
    queryFn: () => fetchAnalytics(`registrations?${buildQs()}`),
    enabled: Boolean(token) && activeView === 'REGISTRATION_ANALYTICS',
  });

  const loginQuery = useQuery({
    queryKey: ['analytics-logins', preset, startDate, endDate, search, roleFilter, deviceFilter, loginResultFilter, page],
    queryFn: () => fetchAnalytics(`logins?${buildQs()}`),
    enabled: Boolean(token) && activeView === 'LOGIN_HISTORY',
  });

  const auditQuery = useQuery({
    queryKey: ['analytics-audit', preset, startDate, endDate, search, actionFilter, page],
    queryFn: () => fetchAnalytics(`audit-logs?${buildQs()}`),
    enabled: Boolean(token) && activeView === 'SYSTEM_AUDIT_LOGS',
  });

  const handleRefresh = () => {
    overviewQuery.refetch();
    engagementQuery.refetch();
    visitorsQuery.refetch();
    usersActivityQuery.refetch();
    regQuery.refetch();
    loginQuery.refetch();
    auditQuery.refetch();
  };

  // Export Handler tailored to active view
  const handleExport = (format: 'CSV' | 'EXCEL' | 'PDF') => {
    let title = 'Analytics Report';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];

    if (activeView === 'VISITOR_HISTORY' && visitorsQuery.data?.items) {
      title = 'Visitor History';
      headers = ['Visitor ID', 'First Visit', 'Last Visit', 'Type', 'Location', 'Device', 'Browser', 'OS', 'Landing Page', 'Views', 'Duration(s)', 'Source', 'Reg Status'];
      rows = visitorsQuery.data.items.map((v: any) => [
        v.visitorId,
        formatDateTime(v.firstVisitAt),
        formatDateTime(v.lastVisitAt),
        v.visitorType,
        `${v.location?.city || 'Unknown'}, ${v.location?.state || ''}`,
        v.deviceType,
        v.browser,
        v.os,
        v.landingPage,
        v.totalPageViews,
        v.totalTimeSpentSeconds,
        v.trafficSource,
        v.registrationStatus,
      ]);
    } else if (activeView === 'USER_ACTIVITY' && usersActivityQuery.data?.items) {
      title = 'User Activity Report';
      headers = ['User ID', 'Name', 'Email', 'Role', 'Registered', 'Last Login', 'Sessions', 'Pages', 'Applications', 'Jobs Posted', 'Status'];
      rows = usersActivityQuery.data.items.map((u: any) => [
        u.userId,
        u.fullName,
        u.email,
        u.role,
        formatDateTime(u.registrationDate),
        formatDateTime(u.lastLogin),
        u.totalSessions,
        u.pagesVisited,
        u.totalApplications,
        u.jobsPosted,
        u.accountStatus,
      ]);
    } else if (activeView === 'LOGIN_HISTORY' && loginQuery.data?.items) {
      title = 'Login & Session History';
      headers = ['Name', 'Email', 'Role', 'Login Time', 'Logout Time', 'Duration(s)', 'Device', 'Browser', 'IP', 'Result', 'Suspicious'];
      rows = loginQuery.data.items.map((l: any) => [
        l.userName || '—',
        l.userEmail,
        l.userRole,
        formatDateTime(l.loginAt),
        formatDateTime(l.logoutAt),
        l.sessionDurationSeconds || 0,
        l.deviceType,
        l.browser,
        l.ipAddress,
        l.result,
        l.isSuspicious ? 'YES' : 'NO',
      ]);
    } else if (activeView === 'SYSTEM_AUDIT_LOGS' && auditQuery.data?.items) {
      title = 'System Audit Logs';
      headers = ['Timestamp', 'Admin/User Email', 'Action', 'Resource Type', 'Resource ID', 'IP Address', 'Result'];
      rows = auditQuery.data.items.map((a: any) => [
        formatDateTime(a.createdAt),
        a.userEmail || 'system',
        a.action,
        a.resourceType || '',
        a.resourceId || '',
        a.ipAddress || '',
        a.result || 'SUCCESS',
      ]);
    } else if (overviewQuery.data?.mostVisitedPages) {
      title = 'Page Performance & Overview';
      headers = ['Page URL', 'Title', 'Total Views', 'Unique Visitors', 'Avg Time (s)', 'Exit Rate (%)'];
      rows = overviewQuery.data.mostVisitedPages.map((p: any) => [
        p.url,
        p.title,
        p.totalViews,
        p.uniqueVisitors,
        p.avgTimeSpentSeconds,
        p.exitRate,
      ]);
    }

    const fileBase = `sikchakhub_${activeView.toLowerCase()}_${Date.now()}`;
    if (format === 'CSV') exportAnalyticsCSV(fileBase, headers, rows, token, activeView);
    if (format === 'EXCEL') exportAnalyticsExcel(fileBase, title, headers, rows, token, activeView);
    if (format === 'PDF') exportAnalyticsPDF(title, headers, rows, token, activeView);
  };

  // Shared Top Filter & Export Bar
  const renderFilterToolbar = () => (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mr-1">
          <Filter className="w-4 h-4 text-blue-600" />
          <span>Range:</span>
        </div>
        {DATE_PRESETS.map((p) => (
          <button
            key={p.value}
            onClick={() => {
              setPreset(p.value);
              setPage(1);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              preset === p.value
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {p.label}
          </button>
        ))}

        {preset === 'custom' && (
          <div className="flex items-center gap-1.5 ml-1">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={handleRefresh}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
        <button
          onClick={() => handleExport('CSV')}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1"
        >
          <Download className="w-3.5 h-3.5" />
          <span>CSV</span>
        </button>
        <button
          onClick={() => handleExport('EXCEL')}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Excel</span>
        </button>
        <button
          onClick={() => handleExport('PDF')}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-orange-50 text-orange-700 border border-orange-200 flex items-center gap-1"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>PDF</span>
        </button>
      </div>
    </div>
  );

  // =====================================================================
  // 1. VISITOR ANALYTICS DASHBOARD
  // =====================================================================
  const renderVisitorAnalytics = () => {
    if (overviewQuery.isLoading) return <SkeletonCards count={8} />;
    if (overviewQuery.isError) {
      return (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center space-y-1.5">
          <div className="text-sm font-bold text-red-700">Failed to load analytics data</div>
          <div className="text-xs text-red-600">{(overviewQuery.error as Error)?.message || 'Please check backend deployment and retry.'}</div>
        </div>
      );
    }

    const d = overviewQuery.data;
    const k = d?.kpis || {};
    const eng = engagementQuery.data;

    const kpiCards = [
      { label: 'Total Visitors', obj: k.totalVisitors, icon: Users, color: '#2563eb' },
      { label: 'Unique Visitors', obj: k.uniqueVisitors, icon: UserCheck, color: '#0ea5e9', tip: 'Distinct anonymous/registered visitors based on unique visitor IDs.' },
      { label: 'Returning Visitors', obj: k.returningVisitors, icon: Repeat, color: '#f97316', tip: 'Visitors who returned for 2 or more sessions.' },
      { label: 'New Visitors Today', obj: k.newVisitorsToday, icon: UserPlus, color: '#10b981' },
      { label: 'Active Visitors Now', obj: k.activeVisitorsNow, icon: Activity, color: '#ef4444', tip: 'Sessions with recorded activity in the last 5 minutes.' },
      { label: 'Total Page Views', obj: k.totalPageViews, icon: Eye, color: '#2563eb' },
      { label: 'Total Sessions', obj: k.totalSessions, icon: Globe, color: '#6366f1' },
      { label: 'Avg Session Duration', obj: k.avgSessionDuration, icon: Clock, color: '#0ea5e9', isDuration: true, tip: 'Average active session length from first to last page interaction.' },
      { label: 'Bounce Rate', obj: k.bounceRate, icon: TrendingDown, color: '#f97316', suffix: '%', tip: 'Percentage of sessions with only a single page view.' },
      { label: 'Total Registered Users', obj: k.totalRegisteredUsers, icon: CheckCircle2, color: '#10b981' },
      { label: 'Conversion Rate', obj: k.conversionRate, icon: Percent, color: '#2563eb', suffix: '%', tip: 'Share of unique visitors who completed account registration.' },
    ];

    return (
      <div className="space-y-6">
        {/* Top 11 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {kpiCards.map((card, i) => {
            const Icon = card.icon;
            const val = card.obj?.value ?? 0;
            const delta = card.obj?.deltaPct ?? 0;
            const isUp = delta >= 0;
            return (
              <div key={i} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide flex items-center">
                    {card.label}
                    {card.tip && <MetricTooltip text={card.tip} />}
                  </span>
                  <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-100">
                    <Icon className="w-4 h-4" style={{ color: card.color }} />
                  </div>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <div className="text-2xl font-bold text-slate-900">
                      {card.isDuration ? formatDuration(val) : `${val}${card.suffix || ''}`}
                    </div>
                    <div className={`text-[11px] font-semibold flex items-center gap-1 mt-0.5 ${isUp ? 'text-emerald-600' : 'text-red-600'}`}>
                      {isUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      <span>{delta > 0 ? `+${delta}%` : `${delta}%`} vs prev period</span>
                    </div>
                  </div>
                  <Sparkline data={card.obj?.trend || []} color={card.color} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Visitor Growth Line Chart + Granularity Switcher */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Visitor Growth & Page Views</h3>
              <p className="text-xs text-slate-500">Real recorded visitor sessions and page views over time</p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setGranularity(g)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition ${
                    granularity === g ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {d?.growthSeries?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                {d.growthSeries.length <= 2 ? (
                  <BarChart data={d.growthSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="uniqueVisitors" name="Unique Visitors" fill="#2563eb" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="returningVisitors" name="Returning Visitors" fill="#f97316" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="pageViews" name="Page Views" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : (
                  <LineChart data={d.growthSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line type="monotone" dataKey="uniqueVisitors" name="Unique Visitors" stroke="#2563eb" strokeWidth={2} />
                    <Line type="monotone" dataKey="returningVisitors" name="Returning Visitors" stroke="#f97316" strokeWidth={2} />
                    <Line type="monotone" dataKey="pageViews" name="Page Views" stroke="#10b981" strokeWidth={2} />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-xs text-slate-400">No visitor traffic recorded in selected range yet.</div>
          )}
        </div>

        {/* Traffic Overview + Device & OS Analytics */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
            <h3 className="text-sm font-bold text-slate-900 mb-1">Traffic Sources Overview</h3>
            <p className="text-xs text-slate-500 mb-4">Classified from referrer and UTM campaign parameters</p>
            {d?.trafficOverview?.length ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={d.trafficOverview} dataKey="sessions" nameKey="source" cx="50%" cy="50%" innerRadius={55} outerRadius={90} paddingAngle={3}>
                      {d.trafficOverview.map((_: any, idx: number) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-48 flex items-center justify-center text-xs text-slate-400">No session source data in selected period.</div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-1">Device, Browser & OS Analytics</h3>
              <p className="text-xs text-slate-500">Breakdown derived from HTTP User-Agent</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(d?.devices?.deviceTypes || []).map((dev: any) => (
                <div key={dev.name} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
                  {dev.name === 'MOBILE' ? (
                    <Smartphone className="w-4 h-4 text-orange-500" />
                  ) : dev.name === 'TABLET' ? (
                    <Tablet className="w-4 h-4 text-blue-500" />
                  ) : (
                    <Monitor className="w-4 h-4 text-blue-600" />
                  )}
                  <div>
                    <div className="text-sm font-bold text-slate-900">{dev.value}</div>
                    <div className="text-[10px] font-semibold text-slate-500">{dev.name}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-4 pt-2">
              <div>
                <h4 className="text-[11px] font-bold text-slate-500 uppercase mb-2">Top Browsers</h4>
                <div className="space-y-1.5">
                  {(d?.devices?.browsers || []).slice(0, 5).map((b: any) => (
                    <div key={b.name} className="flex justify-between text-xs">
                      <span className="text-slate-700 font-medium">{b.name}</span>
                      <span className="font-bold text-slate-900">{b.value}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h4 className="text-[11px] font-bold text-slate-500 uppercase mb-2">Operating Systems</h4>
                <div className="space-y-1.5">
                  {(d?.devices?.operatingSystems || []).slice(0, 5).map((o: any) => (
                    <div key={o.name} className="flex justify-between text-xs">
                      <span className="text-slate-700 font-medium">{o.name}</span>
                      <span className="font-bold text-slate-900">{o.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Geographic Distribution & Conversion Funnel */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Approximate Geographic Distribution</h3>
                <p className="text-xs text-slate-500">IP/Edge proxy-derived approximate region (no GPS coordinates collected)</p>
              </div>
              <MapPin className="w-4 h-4 text-orange-500" />
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <h4 className="text-[10px] font-bold text-slate-400 uppercase mb-2">Countries</h4>
                {(d?.geography?.countries || []).slice(0, 6).map((g: any) => (
                  <div key={g.name} className="flex justify-between py-1 border-b border-slate-100">
                    <span className="truncate text-slate-700">{g.name}</span>
                    <span className="font-bold">{g.visitors}</span>
                  </div>
                ))}
              </div>
              <div>
                <h4 className="text-[10px] font-bold text-slate-400 uppercase mb-2">States</h4>
                {(d?.geography?.states || []).slice(0, 6).map((g: any) => (
                  <div key={g.name} className="flex justify-between py-1 border-b border-slate-100">
                    <span className="truncate text-slate-700">{g.name}</span>
                    <span className="font-bold">{g.visitors}</span>
                  </div>
                ))}
              </div>
              <div>
                <h4 className="text-[10px] font-bold text-slate-400 uppercase mb-2">Cities</h4>
                {(d?.geography?.cities || []).slice(0, 6).map((g: any) => (
                  <div key={g.name} className="flex justify-between py-1 border-b border-slate-100">
                    <span className="truncate text-slate-700">{g.name}</span>
                    <span className="font-bold">{g.visitors}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Registration Conversion Funnel */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Conversion Funnel (Job Seekers vs Job Posters)</h3>
            <p className="text-xs text-slate-500">Stage progression & drop-off based strictly on recorded events</p>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {(d?.funnel?.jobSeekers || []).map((st: any, idx: number) => {
                const posterStage = d?.funnel?.jobPosters?.[idx];
                return (
                  <div key={st.stage} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div className="flex items-center justify-between font-semibold text-slate-800">
                      <span>{idx + 1}. {st.stage}</span>
                      <span className="text-blue-600">{st.count} Seekers • {posterStage?.count ?? 0} Posters</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                      <span>Step Conv: <strong className="text-emerald-600">{st.stepConversionPct}%</strong></span>
                      <span>Drop-off: <strong className="text-orange-600">{st.dropOffPct}% ({st.dropOffCount})</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Engagement Summary Cards */}
        {eng && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Platform User Engagement Overview</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100">
                <span className="text-slate-500 block">Active Job Seekers (30d)</span>
                <strong className="text-lg text-blue-700">{eng.jobSeekers.active} / {eng.jobSeekers.total}</strong>
                <span className="block text-[11px] text-slate-500 mt-0.5">CV Upload Rate: {eng.jobSeekers.cvUploadRatePct}%</span>
              </div>
              <div className="p-3 rounded-xl bg-orange-50/60 border border-orange-100">
                <span className="text-slate-500 block">Shortlist Rate</span>
                <strong className="text-lg text-orange-700">{eng.jobSeekers.shortlistRatePct}%</strong>
                <span className="block text-[11px] text-slate-500 mt-0.5">Applications: {eng.jobSeekers.applicationsSubmitted}</span>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100">
                <span className="text-slate-500 block">Verified Institutions</span>
                <strong className="text-lg text-emerald-700">{eng.jobPosters.activeInstitutions} / {eng.jobPosters.totalEmployers}</strong>
                <span className="block text-[11px] text-slate-500 mt-0.5">Active Vacancies: {eng.jobPosters.activeVacancies}</span>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-100">
                <span className="text-slate-500 block">Avg Applicants / Job</span>
                <strong className="text-lg text-indigo-700">{eng.jobPosters.avgApplicantsPerJob}</strong>
                <span className="block text-[11px] text-slate-500 mt-0.5">Paid Conv: {eng.jobPosters.subscriptionConversionRatePct}%</span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // =====================================================================
  // 2. TRAFFIC SOURCES VIEW
  // =====================================================================
  const renderTrafficSources = () => {
    const d = overviewQuery.data;
    if (overviewQuery.isLoading) return <SkeletonCards count={4} />;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-4">Traffic Channel Distribution</h3>
            {d?.trafficOverview?.length ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={d.trafficOverview} dataKey="sessions" nameKey="source" cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={3}>
                      {d.trafficOverview.map((_: any, idx: number) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-16 text-center">No traffic data recorded for selected period.</p>
            )}
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-4">Channel Breakdown Table</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2">Traffic Source</th>
                  <th className="py-2 text-right">Sessions</th>
                  <th className="py-2 text-right">Unique Visitors</th>
                </tr>
              </thead>
              <tbody>
                {(d?.trafficOverview || []).map((t: any) => (
                  <tr key={t.source} className="border-b border-slate-100">
                    <td className="py-2.5 font-semibold text-slate-800">{t.source}</td>
                    <td className="py-2.5 text-right font-bold">{t.sessions}</td>
                    <td className="py-2.5 text-right text-blue-600 font-bold">{t.uniqueVisitors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // =====================================================================
  // 3. PAGE PERFORMANCE VIEW
  // =====================================================================
  const renderPagePerformance = () => {
    const pages = overviewQuery.data?.mostVisitedPages || [];
    const eng = engagementQuery.data;
    if (overviewQuery.isLoading) return <SkeletonCards count={4} />;
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-4">Most Visited Pages (Bar Chart)</h3>
          {pages.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pages.slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="url" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="totalViews" name="Total Views" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="uniqueVisitors" name="Unique Visitors" fill="#f97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-12 text-center">No page view data recorded yet.</p>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">Ranked Page Performance</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-2.5">Page URL</th>
                  <th className="px-4 py-2.5">Page Title</th>
                  <th className="px-4 py-2.5 text-right">Total Views</th>
                  <th className="px-4 py-2.5 text-right">Unique Visitors</th>
                  <th className="px-4 py-2.5 text-right">Avg Time Spent</th>
                  <th className="px-4 py-2.5 text-right">Exit Rate</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((p: any) => (
                  <tr key={p.url} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-blue-600">{p.url}</td>
                    <td className="px-4 py-2.5 text-slate-700 truncate max-w-xs">{p.title}</td>
                    <td className="px-4 py-2.5 text-right font-bold">{p.totalViews}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{p.uniqueVisitors}</td>
                    <td className="px-4 py-2.5 text-right">{formatDuration(p.avgTimeSpentSeconds)}</td>
                    <td className="px-4 py-2.5 text-right text-orange-600 font-semibold">{p.exitRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {eng && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <h4 className="text-xs font-bold text-slate-900 mb-2">Popular Subjects</h4>
              {(eng.platform.popularSubjects || []).map((s: any) => (
                <div key={s.name} className="flex justify-between text-xs py-1 border-b border-slate-100">
                  <span>{s.name}</span><strong>{s.count} jobs</strong>
                </div>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <h4 className="text-xs font-bold text-slate-900 mb-2">Popular Teaching Levels</h4>
              {(eng.platform.popularLevels || []).map((l: any) => (
                <div key={l.name} className="flex justify-between text-xs py-1 border-b border-slate-100">
                  <span>{l.name}</span><strong>{l.count} jobs</strong>
                </div>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <h4 className="text-xs font-bold text-slate-900 mb-2">Popular Job Locations</h4>
              {(eng.platform.popularLocations || []).map((l: any) => (
                <div key={l.name} className="flex justify-between text-xs py-1 border-b border-slate-100">
                  <span>{l.name}</span><strong>{l.count} jobs</strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  // =====================================================================
  // 4. VISITOR HISTORY TABLE + DETAIL DRAWER
  // =====================================================================
  const renderVisitorHistory = () => {
    const data = visitorsQuery.data;
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-2.5 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search visitor ID, city, browser, landing page..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:border-blue-500"
            />
          </div>
          <select value={visitorTypeFilter} onChange={(e) => { setVisitorTypeFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Types</option>
            <option value="NEW">New</option>
            <option value="RETURNING">Returning</option>
            <option value="REGISTERED">Registered</option>
          </select>
          <select value={deviceFilter} onChange={(e) => { setDeviceFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Devices</option>
            <option value="DESKTOP">Desktop</option>
            <option value="MOBILE">Mobile</option>
            <option value="TABLET">Tablet</option>
          </select>
          <select value={trafficFilter} onChange={(e) => { setTrafficFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Sources</option>
            <option value="DIRECT">Direct</option>
            <option value="ORGANIC_SEARCH">Organic Search</option>
            <option value="SOCIAL">Social</option>
            <option value="REFERRAL">Referral</option>
            <option value="CAMPAIGN">Campaign</option>
          </select>
          <select value={regStatusFilter} onChange={(e) => { setRegStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Reg Status</option>
            <option value="ANONYMOUS">Anonymous</option>
            <option value="STARTED">Started</option>
            <option value="COMPLETED">Completed</option>
            <option value="VERIFIED">Verified</option>
          </select>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3">Visitor ID</th>
                  <th className="px-4 py-3">First / Last Visit</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Approx. Location</th>
                  <th className="px-4 py-3">Device / Browser / OS</th>
                  <th className="px-4 py-3">Landing Page</th>
                  <th className="px-4 py-3 text-right">Pages / Views</th>
                  <th className="px-4 py-3 text-right">Duration</th>
                  <th className="px-4 py-3">Source & Reg</th>
                </tr>
              </thead>
              <tbody>
                {visitorsQuery.isLoading ? (
                  <tr><td colSpan={9} className="p-8 text-center text-slate-400">Loading visitor logs...</td></tr>
                ) : !data?.items?.length ? (
                  <tr><td colSpan={9} className="p-8 text-center text-slate-400">No visitors match current filters.</td></tr>
                ) : (
                  data.items.map((v: any) => (
                    <tr
                      key={v.visitorId}
                      onClick={() => setSelectedVisitorId(v.visitorId)}
                      className="border-t border-slate-100 hover:bg-blue-50/40 cursor-pointer transition"
                    >
                      <td className="px-4 py-2.5 font-mono text-blue-600 font-semibold">{v.visitorId}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <div>{formatDateTime(v.firstVisitAt)}</div>
                        <div className="text-[10px] text-slate-400">Last: {formatDateTime(v.lastVisitAt)}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          v.visitorType === 'REGISTERED' ? 'bg-emerald-100 text-emerald-700' :
                          v.visitorType === 'RETURNING' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'
                        }`}>{v.visitorType}</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{v.location?.city || 'Unknown'}, {v.location?.country || 'India'}</td>
                      <td className="px-4 py-2.5 text-slate-600">{v.deviceType} • {v.browser} • {v.os}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">{v.landingPage}</td>
                      <td className="px-4 py-2.5 text-right">{(v.pagesVisited || []).length} / <strong>{v.totalPageViews}</strong></td>
                      <td className="px-4 py-2.5 text-right">{formatDuration(v.totalTimeSpentSeconds)}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-700">{v.trafficSource}</div>
                        <div className="text-[10px] text-slate-500">{v.registrationStatus}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {data && data.pages > 1 && (
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>Showing page {data.page} of {data.pages} ({data.total} visitors)</span>
              <div className="flex gap-1.5">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
                <button disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // =====================================================================
  // 5. USER ACTIVITY HISTORY (REGISTERED USERS)
  // =====================================================================
  const renderUserActivity = () => {
    const data = usersActivityQuery.data;
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-2.5 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search user name, email, mobile, or user ID..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:border-blue-500"
            />
          </div>
          <select value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Account Types</option>
            <option value="TEACHER">Job Seekers / Teachers</option>
            <option value="EMPLOYER">Job Posters / Employers</option>
            <option value="HR">HR Accounts</option>
            <option value="ADMIN">Super Admins</option>
          </select>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3">User Name & ID</th>
                  <th className="px-4 py-3">Account Type</th>
                  <th className="px-4 py-3">Registered / Last Login</th>
                  <th className="px-4 py-3">Last Active</th>
                  <th className="px-4 py-3 text-right">Sessions / Pages</th>
                  <th className="px-4 py-3 text-right">Applications / Jobs</th>
                  <th className="px-4 py-3 text-right">Profile %</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {usersActivityQuery.isLoading ? (
                  <tr><td colSpan={8} className="p-8 text-center text-slate-400">Loading user activity...</td></tr>
                ) : !data?.items?.length ? (
                  <tr><td colSpan={8} className="p-8 text-center text-slate-400">No users matched.</td></tr>
                ) : (
                  data.items.map((u: any) => (
                    <tr
                      key={u.userId}
                      onClick={() => setSelectedUserId(u.userId)}
                      className="border-t border-slate-100 hover:bg-blue-50/40 cursor-pointer transition"
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-slate-900">{u.fullName}</div>
                        <div className="text-[10px] font-mono text-slate-400">{u.userId}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">{u.role}</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <div>{formatDateTime(u.registrationDate)}</div>
                        <div className="text-[10px] text-slate-400">Login: {formatDateTime(u.lastLogin)}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{formatDateTime(u.lastActive)}</td>
                      <td className="px-4 py-2.5 text-right">{u.totalSessions} / <strong>{u.pagesVisited}</strong></td>
                      <td className="px-4 py-2.5 text-right">{u.totalApplications} apps • {u.jobsPosted} jobs</td>
                      <td className="px-4 py-2.5 text-right">{u.profileCompletion !== null ? `${u.profileCompletion}%` : '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.accountStatus === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                        }`}>{u.accountStatus}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {data && data.pages > 1 && (
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>Page {data.page} of {data.pages} ({data.total} users)</span>
              <div className="flex gap-1.5">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
                <button disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // =====================================================================
  // 6. REGISTRATION ANALYTICS
  // =====================================================================
  const renderRegistrationAnalytics = () => {
    if (regQuery.isLoading) return <SkeletonCards count={6} />;
    const d = regQuery.data;
    const s = d?.summary || {};
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          {[
            { label: 'Job Seekers Registered', val: s.totalSeekers ?? 0, sub: 'Teachers / Faculty' },
            { label: 'Job Posters Registered', val: s.totalPosters ?? 0, sub: 'Schools / Institutes' },
            { label: 'Verified Email / Mobile', val: `${s.verifiedEmail ?? 0} / ${s.verifiedMobile ?? 0}`, sub: `Fully Verified: ${s.fullyVerified ?? 0}` },
            { label: 'Pending Verification', val: s.pendingVerification ?? 0, sub: `Completion Rate: ${s.completionRatePct ?? 0}%` },
            { label: 'Abandoned Signups', val: s.abandonedCount ?? 0, sub: `Started: ${s.signupStartedCount ?? 0}` },
          ].map((c, idx) => (
            <div key={idx} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 uppercase">{c.label}</span>
              <div className="text-2xl font-bold text-slate-900 mt-1">{c.val}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{c.sub}</div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">Job Seeker vs Job Poster Registrations</h3>
            <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button key={g} onClick={() => setGranularity(g)} className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${granularity === g ? 'bg-white text-blue-600' : 'text-slate-600'}`}>{g}</button>
              ))}
            </div>
          </div>
          {d?.timeline?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="jobSeekers" name="Job Seekers" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="jobPosters" name="Job Posters" fill="#f97316" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-12 text-center">No registrations recorded in this date window.</p>
          )}
        </div>
      </div>
    );
  };

  // =====================================================================
  // 7. LOGIN & SESSION HISTORY
  // =====================================================================
  const renderLoginHistory = () => {
    const data = loginQuery.data;
    const sum = data?.summary || {};
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4"><span className="text-[11px] font-bold text-slate-500 uppercase">Total Login Events</span><div className="text-2xl font-bold mt-1">{sum.total ?? 0}</div></div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4"><span className="text-[11px] font-bold text-emerald-600 uppercase">Successful Logins</span><div className="text-2xl font-bold text-emerald-700 mt-1">{sum.successCount ?? 0}</div></div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4"><span className="text-[11px] font-bold text-orange-600 uppercase">Failed Attempts</span><div className="text-2xl font-bold text-orange-700 mt-1">{sum.failedCount ?? 0}</div></div>
          <div className="bg-white border border-red-200 rounded-2xl p-4"><span className="text-[11px] font-bold text-red-600 uppercase flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Suspicious Patterns</span><div className="text-2xl font-bold text-red-700 mt-1">{sum.suspiciousCount ?? 0}</div></div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search user, email, IP address..." className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl outline-none" />
          </div>
          <select value={loginResultFilter} onChange={(e) => { setLoginResultFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Results</option>
            <option value="SUCCESS">Successful</option>
            <option value="FAILED">Failed</option>
          </select>
          <select value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Roles</option>
            <option value="TEACHER">Teacher</option>
            <option value="EMPLOYER">Employer</option>
            <option value="HR">HR</option>
            <option value="ADMIN">Admin</option>
          </select>
          <select value={deviceFilter} onChange={(e) => { setDeviceFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="ALL">All Devices</option>
            <option value="DESKTOP">Desktop</option>
            <option value="MOBILE">Mobile</option>
            <option value="TABLET">Tablet</option>
          </select>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Login / Logout Time</th>
                  <th className="px-4 py-3 text-right">Duration</th>
                  <th className="px-4 py-3">Device / Browser</th>
                  <th className="px-4 py-3">IP & Approx. Location</th>
                  <th className="px-4 py-3">Result & Session Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items || []).map((l: any) => (
                  <tr key={l.id} className={`border-t border-slate-100 ${l.isSuspicious ? 'bg-red-50/40' : ''}`}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{l.userName || 'Unmatched'}</div>
                      <div className="text-[11px] text-slate-500">{l.userEmail}</div>
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{l.userRole}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      <div>In: {formatDateTime(l.loginAt)}</div>
                      <div className="text-[10px] text-slate-400">Out: {formatDateTime(l.logoutAt)}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right">{formatDuration(l.sessionDurationSeconds)}</td>
                    <td className="px-4 py-2.5 text-slate-600">{l.deviceType} • {l.browser} ({l.os})</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">
                      <div>{l.ipAddress}</div>
                      <div className="font-sans text-[10px] text-slate-400">{l.location?.city || 'Unknown'}, {l.location?.country || 'India'}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        l.result === 'SUCCESS' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                      }`}>{l.result} • {l.sessionStatus}</span>
                      {l.isSuspicious && <span className="ml-1 px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold">SUSPICIOUS</span>}
                      {l.failureReason && <div className="text-[10px] text-red-600 mt-0.5">{l.failureReason}</div>}
                    </td>
                  </tr>
                ))}
                {!loginQuery.isLoading && !data?.items?.length && (
                  <tr><td colSpan={7} className="p-8 text-center text-slate-400">No login records found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // =====================================================================
  // 8. SYSTEM ACTIVITY & ADMIN AUDIT LOGS (APPEND-ONLY)
  // =====================================================================
  const renderAuditLogs = () => {
    const data = auditQuery.data;
    return (
      <div className="space-y-4">
        <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 flex items-center justify-between text-xs text-blue-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span><strong>Append-Only Security Audit Trail:</strong> Administrative actions, exports, login events, and system updates are immutable and cannot be altered or deleted.</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search admin email, action, target ID, or IP..." className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl outline-none" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Admin / Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target Record</th>
                  <th className="px-4 py-3">IP Address</th>
                  <th className="px-4 py-3">Result & Metadata</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items || []).map((log: any) => (
                  <tr key={log.id} className="border-t border-slate-100">
                    <td className="px-4 py-2.5 text-slate-600">{formatDateTime(log.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{log.adminName || log.userEmail || 'System'}</div>
                      <div className="text-[10px] font-mono text-slate-400">{log.userId}</div>
                    </td>
                    <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">{log.action}</span></td>
                    <td className="px-4 py-2.5 text-slate-700">{log.resourceType} • <span className="font-mono">{log.resourceId}</span></td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">{log.ipAddress || '—'}</td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-600">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold mr-2">{log.result || 'SUCCESS'}</span>
                      <span className="truncate">{JSON.stringify(log.details || {}).slice(0, 80)}</span>
                    </td>
                  </tr>
                ))}
                {!auditQuery.isLoading && !data?.items?.length && (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-400">No audit records in selected window.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {data && data.pages > 1 && (
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>Page {data.page} of {data.pages} ({data.total} logs)</span>
              <div className="flex gap-1.5">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
                <button disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {renderFilterToolbar()}

      {activeView === 'VISITOR_ANALYTICS' && renderVisitorAnalytics()}
      {activeView === 'TRAFFIC_SOURCES' && renderTrafficSources()}
      {activeView === 'PAGE_PERFORMANCE' && renderPagePerformance()}
      {activeView === 'VISITOR_HISTORY' && renderVisitorHistory()}
      {activeView === 'USER_ACTIVITY' && renderUserActivity()}
      {activeView === 'REGISTRATION_ANALYTICS' && renderRegistrationAnalytics()}
      {activeView === 'LOGIN_HISTORY' && renderLoginHistory()}
      {activeView === 'SYSTEM_AUDIT_LOGS' && renderAuditLogs()}

      {/* VISITOR DETAIL MODAL */}
      {selectedVisitorId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Visitor Journey & Profile</h3>
                <p className="text-xs font-mono text-blue-600">{selectedVisitorId}</p>
              </div>
              <button onClick={() => setSelectedVisitorId(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-5">
              {visitorDetailQuery.isLoading ? (
                <p className="text-xs text-slate-500">Loading visitor journey...</p>
              ) : visitorDetailQuery.data ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div><span className="text-slate-400 block">First Visit</span><strong>{formatDateTime(visitorDetailQuery.data.visitor.firstVisitAt)}</strong></div>
                    <div><span className="text-slate-400 block">Last Visit</span><strong>{formatDateTime(visitorDetailQuery.data.visitor.lastVisitAt)}</strong></div>
                    <div><span className="text-slate-400 block">Sessions / Views</span><strong>{visitorDetailQuery.data.visitor.totalSessions} / {visitorDetailQuery.data.visitor.totalPageViews}</strong></div>
                    <div><span className="text-slate-400 block">Device & Browser</span><strong>{visitorDetailQuery.data.visitor.deviceType} • {visitorDetailQuery.data.visitor.browser}</strong></div>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase mb-3">Chronological Visitor Journey</h4>
                    <div className="space-y-2 border-l-2 border-blue-200 pl-4">
                      {(visitorDetailQuery.data.journey || []).map((ev: any, idx: number) => (
                        <div key={ev.id || idx} className="text-xs">
                          <div className="font-semibold text-slate-900 capitalize">{ev.label} <span className="font-mono text-[11px] text-blue-600">{ev.pageUrl}</span></div>
                          <div className="text-[10px] text-slate-400">{formatDateTime(ev.timestamp)} • {ev.category}</div>
                        </div>
                      ))}
                      {!visitorDetailQuery.data.journey?.length && <p className="text-xs text-slate-400">No events recorded for this visitor.</p>}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* USER ACTIVITY TIMELINE MODAL */}
      {selectedUserId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">User Activity Timeline</h3>
                <p className="text-xs font-mono text-blue-600">{selectedUserId}</p>
              </div>
              <button onClick={() => setSelectedUserId(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-5">
              {userDetailQuery.isLoading ? (
                <p className="text-xs text-slate-500">Loading user activity timeline...</p>
              ) : userDetailQuery.data ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div><span className="text-slate-400 block">Name</span><strong>{userDetailQuery.data.user.fullName}</strong></div>
                    <div><span className="text-slate-400 block">Email</span><strong className="truncate block">{userDetailQuery.data.user.email}</strong></div>
                    <div><span className="text-slate-400 block">Role</span><strong>{userDetailQuery.data.user.role}</strong></div>
                    <div><span className="text-slate-400 block">Verification</span><strong>{userDetailQuery.data.user.verificationStatus || 'PENDING'}</strong></div>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase mb-3">Chronological Activity History</h4>
                    <div className="space-y-2.5 border-l-2 border-orange-200 pl-4">
                      {(userDetailQuery.data.timeline || []).map((item: any, idx: number) => (
                        <div key={item.id || idx} className="text-xs">
                          <div className="font-semibold text-slate-900">{item.title}</div>
                          {item.description && <div className="text-slate-600">{item.description}</div>}
                          <div className="text-[10px] text-slate-400">{formatDateTime(item.timestamp)} • {item.actionType}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
