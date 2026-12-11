import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../components/DashboardLayout';
import {
  MapPin,
  Tv,
  FileImage,
  ShoppingBag,
  Wifi,
  WifiOff,
  ListMusic,
  Clock,
  Activity,
  ArrowUpRight,
  Layers
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';
import { toast } from 'sonner';
import { getScreenLiveness } from '../components/ScreenRemoteModal';

const AppleChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/80 shadow-xl px-3.5 py-2.5 text-xs">
      {label && (
        <p className="font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || entry.fill || '#6366f1' }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const Dashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [screens, setScreens] = useState([]);
  const [locations, setLocations] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [happyHours, setHappyHours] = useState([]);
  const [contentItems, setContentItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadDashboardData = async () => {
    try {
      const results = await Promise.allSettled([
        api.get('/dashboard/stats'),
        api.get('/screens'),
        api.get('/locations'),
        api.get('/playlists'),
        api.get('/happy-hours'),
        api.get('/content')
      ]);

      if (results[0].status === 'fulfilled') setStats(results[0].value.data);
      if (results[1].status === 'fulfilled') setScreens(results[1].value.data || []);
      if (results[2].status === 'fulfilled') setLocations(results[2].value.data || []);
      if (results[3].status === 'fulfilled') setPlaylists(results[3].value.data || []);
      if (results[4].status === 'fulfilled') setHappyHours(results[4].value.data || []);
      if (results[5].status === 'fulfilled') setContentItems(results[5].value.data || []);

      if (results[0].status === 'rejected') {
        toast.error('Eroare la încărcarea statisticilor');
      }
    } catch (error) {
      toast.error('Eroare la încărcarea datelor');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
    const interval = setInterval(loadDashboardData, 15000);
    return () => clearInterval(interval);
  }, []);

  const totalScreens = screens.length > 0 ? screens.length : (stats?.screens ?? 0);
  const onlineScreens = screens.length > 0
    ? screens.filter(s => getScreenLiveness(s).state === 'live').length
    : (stats?.online_screens ?? 0);
  const offlineScreens = Math.max(0, totalScreens - onlineScreens);
  const uptimePercent = totalScreens > 0 ? Math.round((onlineScreens / totalScreens) * 100) : 0;

  const screenHealthData = useMemo(() => {
    if (totalScreens === 0) {
      return [{ name: 'Fără ecrane', value: 1, color: '#cbd5e1' }];
    }
    return [
      { name: 'Online', value: onlineScreens, color: '#10b981' },
      { name: 'Offline', value: offlineScreens, color: '#f43f5e' }
    ].filter(item => item.value > 0);
  }, [totalScreens, onlineScreens, offlineScreens]);

  const locationChartData = useMemo(() => {
    const locMap = {};
    locations.forEach(l => {
      locMap[l.id] = {
        name: l.name?.length > 16 ? `${l.name.slice(0, 15)}…` : (l.name || 'Locație'),
        fullName: l.name || 'Locație',
        Online: 0,
        Offline: 0,
        total: 0
      };
    });

    screens.forEach(s => {
      const lid = s.location_id || 'unassigned';
      if (!locMap[lid]) {
        const rawName = s.location_name || 'Neatribuit';
        locMap[lid] = {
          name: rawName.length > 16 ? `${rawName.slice(0, 15)}…` : rawName,
          fullName: rawName,
          Online: 0,
          Offline: 0,
          total: 0
        };
      }
      if (getScreenLiveness(s).state === 'live') {
        locMap[lid].Online += 1;
      } else {
        locMap[lid].Offline += 1;
      }
      locMap[lid].total += 1;
    });

    return Object.values(locMap)
      .filter(l => l.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [locations, screens]);

  const contentBreakdownData = useMemo(() => {
    const counts = { image: 0, video: 0, web: 0, youtube: 0 };
    contentItems.forEach(item => {
      const t = (item.type || 'image').toLowerCase();
      if (counts[t] !== undefined) {
        counts[t] += 1;
      } else {
        counts.web += 1;
      }
    });
    return [
      { name: 'Imagini', count: counts.image, fill: '#6366f1' },
      { name: 'Video', count: counts.video, fill: '#ec4899' },
      { name: 'Link Web', count: counts.web, fill: '#0ea5e9' },
      { name: 'YouTube', count: counts.youtube, fill: '#f59e0b' }
    ];
  }, [contentItems]);

  const totalMediaMB = useMemo(() => {
    const totalBytes = contentItems.reduce((acc, item) => acc + (Number(item.file_size) || 0), 0);
    return (totalBytes / (1024 * 1024)).toFixed(1);
  }, [contentItems]);

  const scheduleSummaryData = useMemo(() => {
    const activePlaylists = playlists.filter(p => p.status !== 'inactive').length;
    const scheduledPlaylists = playlists.filter(p => p.is_scheduled).length;
    const activeHappy = happyHours.filter(h => h.active !== false).length;
    const inactivePlaylists = Math.max(0, playlists.length - activePlaylists);
    return [
      { name: 'Playlist Active', value: activePlaylists, fill: '#10b981' },
      { name: 'Programate', value: scheduledPlaylists, fill: '#6366f1' },
      { name: 'Happy Hour', value: activeHappy, fill: '#f59e0b' },
      { name: 'Oprite', value: inactivePlaylists, fill: '#94a3b8' }
    ];
  }, [playlists, happyHours]);

  const statCards = [
    {
      label: 'Locații',
      value: stats?.locations ?? locations.length ?? 0,
      icon: MapPin,
      iconBox: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
      testId: 'stat-locations',
      link: '/locations'
    },
    {
      label: 'Ecrane',
      value: totalScreens,
      icon: Tv,
      iconBox: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
      testId: 'stat-screens',
      link: '/screens'
    },
    {
      label: 'Online Acum',
      value: onlineScreens,
      sub: `${uptimePercent}% activ`,
      icon: Wifi,
      iconBox: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      testId: 'stat-online-screens',
      link: '/screens'
    },
    {
      label: 'Produse',
      value: stats?.products ?? 0,
      icon: ShoppingBag,
      iconBox: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
      testId: 'stat-products',
      link: '/products'
    },
    {
      label: 'Fișiere Media',
      value: stats?.content ?? contentItems.length ?? 0,
      sub: `${totalMediaMB} MB`,
      icon: FileImage,
      iconBox: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
      testId: 'stat-content',
      link: '/content'
    }
  ];

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-96">
          <div className="spinner"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="animate-in space-y-6 max-w-[1600px] mx-auto" data-testid="dashboard-page">
        {/* Top Greeting Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
              Bine ai venit, {user?.full_name}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm mt-0.5">
              Performanță rețea ecrane, acoperire locații și conținut media în timp real
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/live-preview')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-sm transition-colors min-h-[44px] md:min-h-0"
            >
              <Activity className="w-4 h-4 text-emerald-500" />
              <span>Monitor Live</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/content')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors min-h-[44px] md:min-h-0"
            >
              <FileImage className="w-4 h-4" />
              <span>Bibliotecă Conținut</span>
            </button>
          </div>
        </div>

        {/* KPI Cards Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {statCards.map((stat) => {
            const Icon = stat.icon;
            return (
              <button
                key={stat.label}
                type="button"
                className="glass-card rounded-3xl p-3.5 sm:p-5 text-left flex items-center justify-between gap-2.5 sm:gap-3 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                data-testid={stat.testId}
                onClick={() => navigate(stat.link)}
              >
                <div className="min-w-0">
                  <p className="text-slate-500 dark:text-slate-400 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider mb-1 leading-tight">
                    {stat.label}
                  </p>
                  <p className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-none tabular-nums">
                    {stat.value}
                  </p>
                  {stat.sub && (
                    <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                      {stat.sub}
                    </p>
                  )}
                </div>
                <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 ${stat.iconBox}`}>
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Primary Analytics Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Screen Health Donut Card */}
          <div className="lg:col-span-5 glass-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Stare Ecrane Live
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Disponibilitate în timp real pe toate ecranele
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/screens')}
                aria-label="Deschide pagina Ecrane"
                title="Vezi toate ecranele"
                className="w-9 h-9 rounded-full bg-slate-100/80 dark:bg-slate-800/80 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            <div className="relative h-56 sm:h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={screenHealthData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="86%"
                    paddingAngle={totalScreens > 0 && onlineScreens > 0 && offlineScreens > 0 ? 4 : 0}
                    cornerRadius={10}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {screenHealthData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<AppleChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
                  {uptimePercent}%
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                  Uptime activ
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <Wifi className="w-4 h-4 shrink-0" />
                  Online
                </span>
                <span className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {onlineScreens}
                </span>
              </div>
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  Offline
                </span>
                <span className="text-lg font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                  {offlineScreens}
                </span>
              </div>
            </div>
          </div>

          {/* Screens by Location Stacked Bar Chart */}
          <div className="lg:col-span-7 glass-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Ecrane per Locație
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Distribuția ecranelor online și offline pe locații active
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/locations')}
                aria-label="Deschide pagina Locații"
                title="Vezi toate locațiile"
                className="w-9 h-9 rounded-full bg-slate-100/80 dark:bg-slate-800/80 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            {locationChartData.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-sm">
                <MapPin className="w-10 h-10 mb-2 opacity-40" />
                <span>Nu există ecrane atribuite locațiilor</span>
              </div>
            ) : (
              <div className="h-64 sm:h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={locationChartData}
                    margin={{ top: 8, right: 8, left: -18, bottom: 8 }}
                    barSize={24}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      angle={locationChartData.length > 4 ? -15 : 0}
                      textAnchor={locationChartData.length > 4 ? 'end' : 'middle'}
                      height={locationChartData.length > 4 ? 44 : 28}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={<AppleChartTooltip />}
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 8 }}
                    />
                    <Bar dataKey="Online" stackId="screens" fill="#10b981" radius={[0, 0, 6, 6]} isAnimationActive={false} />
                    <Bar dataKey="Offline" stackId="screens" fill="#f43f5e" radius={[8, 8, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* Secondary Analytics Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Content Library Breakdown */}
          <div className="glass-card rounded-3xl p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Structură Bibliotecă Media
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tipuri de fișiere și linkuri salvate ({totalMediaMB} MB total)
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/content')}
                aria-label="Deschide pagina Conținut"
                title="Gestionează conținutul"
                className="w-9 h-9 rounded-full bg-slate-100/80 dark:bg-slate-800/80 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0"
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={contentBreakdownData}
                  margin={{ top: 8, right: 12, left: -18, bottom: 4 }}
                  barSize={32}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<AppleChartTooltip />}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 8 }}
                  />
                  <Bar dataKey="count" name="Elemente" radius={[10, 10, 4, 4]} isAnimationActive={false}>
                    {contentBreakdownData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Playlists & Happy Hours Activity Chart */}
          <div className="glass-card rounded-3xl p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Programe & Playlist-uri
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Situația playlist-urilor active, programărilor și Happy Hours
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('/playlists')}
                  aria-label="Deschide Playlist-uri"
                  title="Playlist-uri"
                  className="w-9 h-9 rounded-full bg-slate-100/80 dark:bg-slate-800/80 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <ListMusic className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/happy-hour')}
                  aria-label="Deschide Happy Hour"
                  title="Happy Hour"
                  className="w-9 h-9 rounded-full bg-slate-100/80 dark:bg-slate-800/80 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <Clock className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={scheduleSummaryData}
                  margin={{ top: 8, right: 12, left: -18, bottom: 4 }}
                  barSize={32}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<AppleChartTooltip />}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 8 }}
                  />
                  <Bar dataKey="value" name="Total" radius={[10, 10, 4, 4]} isAnimationActive={false}>
                    {scheduleSummaryData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};
