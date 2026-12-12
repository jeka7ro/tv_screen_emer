import React, { useState, useEffect, useRef, useCallback } from 'react';
import { DashboardLayout } from '../components/DashboardLayout';
import {
    Monitor,
    RefreshCw,
    Maximize2,
    Circle,
    MapPin,
    Clock,
    Image,
    Video,
    Menu,
    List,
    Filter,
} from 'lucide-react';
import { toast } from 'sonner';
import api from '../utils/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Radio as RemoteIcon } from 'lucide-react';
import { ScreenRemoteModal, ClientAppBadge, RemoteControlIcon, getScreenLiveness, ScreenLiveSurface, getTvTelemetrySummary } from '../components/ScreenRemoteModal';

export const LivePreviewDashboard = () => {
    const [screens, setScreens] = useState([]);
    const [locations, setLocations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [selectedScreen, setSelectedScreen] = useState(null);
    const [showFullscreen, setShowFullscreen] = useState(false);
    const [remoteScreen, setRemoteScreen] = useState(null);
    const canControlRemote = (() => {
        try {
            const u = JSON.parse(localStorage.getItem('user') || 'null');
            if (!u) return false;
            return Boolean(u.is_super_admin || u.role === 'admin' || u.role === 'manager');
        } catch {
            return false;
        }
    })();
    const [layoutMode, setLayoutMode] = useState('grid'); // 'grid' | 'seamless' | 'simulare'
    const [simulareScreenIds, setSimulareScreenIds] = useState([]);

    // Filters
    const [filterLocation, setFilterLocation] = useState('all');
    const [filterStatus, setFilterStatus] = useState('all');
    const [filterSyncGroup, setFilterSyncGroup] = useState('all');

    // Auto-refresh
    const [autoRefresh, setAutoRefresh] = useState(true);
    const [lastUpdate, setLastUpdate] = useState(new Date());
    const [mountedCount, setMountedCount] = useState(4);
    const isFetchingRef = useRef(false);

    const loadData = useCallback(async (silent = false) => {
        if (isFetchingRef.current) return;
        isFetchingRef.current = true;
        if (!silent) setLoading(true);
        setRefreshing(true);

        try {
            const [screensRes, locationsRes] = await Promise.all([
                api.get('/screens'),
                api.get('/locations'),
            ]);

            // screens_list already provides current_content_title / current_content_type & location_name
            const screensWithContent = (screensRes.data || []).map((screen) => ({
                ...screen,
                currentContent: screen.current_content_title
                    ? {
                        type: screen.current_content_type === 'playlist'
                            ? 'playlist'
                            : screen.current_content_type === 'menu'
                                ? 'menu'
                                : 'content',
                        name: screen.current_content_title,
                        contentType: screen.current_content_type || 'image',
                    }
                    : null,
            }));

            setScreens(screensWithContent.sort((a, b) =>
                (a.name || '').localeCompare(b.name || '', undefined, { numeric: true })
            ));
            setLocations(locationsRes.data || []);
            setLastUpdate(new Date());
        } catch (error) {
            if (!silent) {
                toast.error('Eroare la încărcarea datelor');
            }
        } finally {
            isFetchingRef.current = false;
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // Auto-refresh every 15 seconds (calm interval, zero N+1 burst)
    useEffect(() => {
        if (!autoRefresh) return;

        const interval = setInterval(() => {
            loadData(true);
        }, 15000);

        return () => clearInterval(interval);
    }, [autoRefresh, loadData]);

    const getLocationName = (locationId) => {
        const location = locations.find(l => l.id === locationId);
        return location ? location.name : 'Unknown';
    };

    const getSyncGroupColor = (syncGroup) => {
        if (!syncGroup) return 'transparent';

        // Generate consistent color based on sync group string
        const hash = syncGroup.split('').reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0);
        const hue = Math.abs(hash) % 360;
        return `hsl(${hue}, 70%, 50%)`;
    };

    // Get unique sync groups
    const syncGroups = [...new Set(screens.filter(s => s.sync_group).map(s => s.sync_group))];

    // Filter screens
    const filteredScreens = screens.filter(screen => {
        if (filterLocation !== 'all' && screen.location_id !== filterLocation) return false;
        if (filterStatus !== 'all') {
            const isLive = getScreenLiveness(screen).state === 'live';
            if (filterStatus === 'online' && !isLive) return false;
            if (filterStatus === 'offline' && isLive) return false;
        }
        if (filterSyncGroup !== 'all') {
            if (filterSyncGroup === 'none' && screen.sync_group) return false;
            if (filterSyncGroup !== 'none' && screen.sync_group !== filterSyncGroup) return false;
        }
        return true;
    });

    // Stagger iframe mounting so 15-30 display iframes do not stampede /api/display at once
    useEffect(() => {
        if (filteredScreens.length <= mountedCount) return;
        const t = setTimeout(() => {
            setMountedCount((c) => Math.min(filteredScreens.length, c + 2));
        }, 160);
        return () => clearTimeout(t);
    }, [filteredScreens.length, mountedCount]);

    const getContentIcon = (content) => {
        if (!content) return <Monitor className="w-5 h-5 text-slate-400" />;

        switch (content.type) {
            case 'content':
                return content.contentType === 'video'
                    ? <Video className="w-5 h-5 text-purple-600" />
                    : <Image className="w-5 h-5 text-blue-600" />;
            case 'menu':
                return <Menu className="w-5 h-5 text-orange-600" />;
            case 'playlist':
                return <List className="w-5 h-5 text-green-600" />;
            default:
                return <Monitor className="w-5 h-5 text-slate-400" />;
        }
    };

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
            <ScreenRemoteModal
                screen={remoteScreen}
                open={Boolean(remoteScreen)}
                onOpenChange={(isOpen) => {
                    if (!isOpen) setRemoteScreen(null);
                }}
                onUpdated={loadData}
            />
            <div className="animate-in">
                {/* Header */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Live Preview</h1>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                            Monitorizare în timp real a tuturor ecranelor
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                        <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                            <Clock className="w-4 h-4 shrink-0" />
                            <span>Actualizat: {lastUpdate.toLocaleTimeString('ro-RO')}</span>
                        </div>

                        <button
                            type="button"
                            onClick={() => setAutoRefresh(!autoRefresh)}
                            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors min-h-[44px] md:min-h-[40px] ${autoRefresh
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                                }`}
                        >
                            {autoRefresh ? 'Auto ON' : 'Auto OFF'}
                        </button>

                        <button
                            type="button"
                            onClick={() => loadData()}
                            disabled={refreshing}
                            className="btn-primary flex items-center gap-2 rounded-full px-5 min-h-[44px] md:min-h-[40px]"
                        >
                            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                            Reîncarcă
                        </button>
                    </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                    <div className="glass-card rounded-3xl p-4 sm:p-5">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-indigo-500/10 rounded-2xl shrink-0">
                                <Monitor className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Ecrane</p>
                                <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{screens.length}</p>
                            </div>
                        </div>
                    </div>

                    <div className="glass-card rounded-3xl p-4 sm:p-5">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-emerald-500/10 rounded-2xl shrink-0">
                                <Circle className="w-5 h-5 text-emerald-600 fill-emerald-600" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Online</p>
                                <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                                    {screens.filter(s => getScreenLiveness(s).state === 'live').length}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="glass-card rounded-3xl p-4 sm:p-5">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-slate-500/10 rounded-2xl shrink-0">
                                <Circle className="w-5 h-5 text-slate-400 fill-slate-400" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Offline</p>
                                <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                                    {screens.filter(s => getScreenLiveness(s).state !== 'live').length}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="glass-card rounded-3xl p-4 sm:p-5">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-purple-500/10 rounded-2xl shrink-0">
                                <Monitor className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Grupuri Sync</p>
                                <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{syncGroups.length}</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Filters */}
                <div className="glass-card rounded-3xl p-4 mb-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:items-center gap-3">
                        <Filter className="hidden lg:block w-5 h-5 text-slate-400 shrink-0" />

                        <div className="lg:flex-1 min-w-0">
                            <Select value={filterLocation} onValueChange={setFilterLocation}>
                                <SelectTrigger className="w-full bg-white/80 dark:bg-slate-800/70 dark:border-slate-700 rounded-full min-h-[44px] md:min-h-[40px]">
                                    <SelectValue placeholder="Toate locațiile" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Toate locațiile</SelectItem>
                                    {locations.map(loc => (
                                        <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="lg:flex-1 min-w-0">
                            <Select value={filterStatus} onValueChange={setFilterStatus}>
                                <SelectTrigger className="w-full bg-white/80 dark:bg-slate-800/70 dark:border-slate-700 rounded-full min-h-[44px] md:min-h-[40px]">
                                    <SelectValue placeholder="Toate statusurile" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Toate statusurile</SelectItem>
                                    <SelectItem value="online">Online</SelectItem>
                                    <SelectItem value="offline">Offline</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="lg:flex-1 min-w-0">
                            <Select value={filterSyncGroup} onValueChange={setFilterSyncGroup}>
                                <SelectTrigger className="w-full bg-white/80 dark:bg-slate-800/70 dark:border-slate-700 rounded-full min-h-[44px] md:min-h-[40px]">
                                    <SelectValue placeholder="Toate grupurile" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Toate grupurile</SelectItem>
                                    <SelectItem value="none">Fără sincronizare</SelectItem>
                                    {syncGroups.map(group => {
                                        const groupName = screens.find(s => s.sync_group === group)?.sync_group_name;
                                        return (
                                            <SelectItem key={group} value={group}>
                                                {groupName || `Grup: ${group.substring(0, 8)}`}
                                            </SelectItem>
                                        );
                                    })}
                                </SelectContent>
                            </Select>
                        </div>

                        {(filterLocation !== 'all' || filterStatus !== 'all' || filterSyncGroup !== 'all') && (
                            <button
                                type="button"
                                onClick={() => {
                                    setFilterLocation('all');
                                    setFilterStatus('all');
                                    setFilterSyncGroup('all');
                                }}
                                className="px-4 py-2 rounded-full text-xs sm:text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0 min-h-[44px] md:min-h-[40px]"
                            >
                                Resetează filtre
                            </button>
                        )}
                    </div>
                </div>

                {/* View Mode Toggle */}
                <div className="flex justify-end mb-5">
                    <div className="bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-full inline-flex items-center gap-1 max-w-full overflow-x-auto">
                        <button
                            type="button"
                            onClick={() => setLayoutMode('grid')}
                            className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${layoutMode === 'grid'
                                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                }`}
                        >
                            Grid
                        </button>
                        <button
                            type="button"
                            onClick={() => setLayoutMode('seamless')}
                            className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${layoutMode === 'seamless'
                                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                }`}
                        >
                            Video Wall
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setLayoutMode('simulare');
                                if (simulareScreenIds.length === 0) {
                                    setSimulareScreenIds(screens.slice(0, 3).map(s => s.id));
                                }
                            }}
                            className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${layoutMode === 'simulare'
                                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                }`}
                        >
                            Simulare Live
                        </button>
                    </div>
                </div>

                {/* Screen Grid / Seamless Wall */}
                {layoutMode === 'simulare' ? (
                    /* Simulare Live - Storefront with Video Wall overlay on TV area */
                    <div className="flex flex-col items-center gap-4">
                        {/* Screen selector */}
                        <div className="w-full max-w-[1200px] flex flex-wrap items-center gap-2 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
                            <span className="text-sm font-semibold text-slate-600 dark:text-slate-400 mr-2">Ecrane afișate:</span>
                            {screens.map(s => {
                                const isSelected = simulareScreenIds.includes(s.id);
                                const count = simulareScreenIds.length;
                                return (
                                    <button
                                        key={s.id}
                                        onClick={() => {
                                            if (isSelected) {
                                                setSimulareScreenIds(prev => prev.filter(id => id !== s.id));
                                            } else if (count < 3) {
                                                setSimulareScreenIds(prev => [...prev, s.id]);
                                            }
                                        }}
                                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${isSelected
                                            ? 'bg-blue-600 text-white border-blue-700 shadow-md'
                                            : count >= 3
                                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed'
                                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-600 hover:border-blue-400'
                                            }`}
                                    >
                                        {s.name}
                                    </button>
                                );
                            })}
                            <span className="text-[11px] text-slate-400 ml-auto">{simulareScreenIds.length}/3 selectate</span>
                        </div>

                        <div
                            className="relative bg-black rounded-2xl overflow-hidden shadow-2xl border-4 border-slate-800"
                            style={{
                                width: '100%',
                                maxWidth: '1200px',
                                aspectRatio: '16/9',
                                backgroundImage: 'url(/storefront.jpg)',
                                backgroundSize: 'cover',
                                backgroundPosition: 'center 5%',
                                backgroundRepeat: 'no-repeat'
                            }}
                        >
                            {/* Video-wall container covering all 3 TVs */}
                            {(() => {
                                const selectedScreens = simulareScreenIds
                                    .map(id => screens.find(s => s.id === id))
                                    .filter(Boolean);
                                if (selectedScreens.length === 0) return (
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <span className="text-white/60 text-lg">Selectează ecrane pentru simulare</span>
                                    </div>
                                );

                                return (
                                    <div
                                        className="absolute flex"
                                        style={{
                                            left: '25.5%',
                                            top: '50%',
                                            width: '48%',
                                            height: '30%',
                                            gap: '0.6%',
                                        }}
                                    >
                                        {selectedScreens.slice(0, 3).map((s, idx) => (
                                            <div
                                                key={s.id}
                                                className="relative flex-1 overflow-hidden rounded-sm shadow-[0_0_20px_rgba(0,0,0,0.8)]"
                                            >
                                                <iframe
                                                    src={`/display/${s.slug}?preview=true`}
                                                    title={s.name}
                                                    className="absolute inset-0 border-0 w-[1920px] h-[1080px]"
                                                    style={{
                                                        pointerEvents: 'none',
                                                        transformOrigin: 'top left',
                                                    }}
                                                    ref={el => {
                                                        if (el) {
                                                            const container = el.parentElement;
                                                            const scaleX = container.offsetWidth / 1920;
                                                            const scaleY = container.offsetHeight / 1080;
                                                            el.style.transform = `scale(${Math.min(scaleX, scaleY)})`;
                                                        }
                                                    }}
                                                />
                                                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-1 z-10">
                                                    <span className="text-[8px] font-bold text-white/90 uppercase tracking-wider">{s.name}</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                );
                            })()}

                            {/* Legend overlay */}
                            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-black/60 backdrop-blur-md px-4 py-2 rounded-2xl border border-white/10 z-20">
                                <span className="text-[10px] font-bold text-white/80 uppercase tracking-wider">Simulare Live — Vedere Reală Locație</span>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className={
                        layoutMode === 'seamless'
                            ? "bg-slate-950 p-8 md:p-12 rounded-2xl overflow-auto w-full max-w-full space-y-12 min-h-[600px] border border-slate-800 shadow-2xl flex flex-col items-center"
                            : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
                    }>
                        {layoutMode === 'seamless' ? (
                            (() => {
                                const groups = {};
                                filteredScreens.forEach(s => {
                                    const gid = s.sync_group || 'un-synced';
                                    if (!groups[gid]) groups[gid] = [];
                                    groups[gid].push(s);
                                });

                                return Object.keys(groups).map(gid => {
                                    const groupScreens = groups[gid].sort((a, b) => (a.cascade_offset || 0) - (b.cascade_offset || 0));
                                    const sample = groupScreens[0];
                                    const isMatrix = sample.sync_type?.startsWith('matrix');

                                    let cols = groupScreens.length, rows = 1;
                                    if (isMatrix) {
                                        const dims = sample.sync_type.split(':')[1].split('x');
                                        cols = parseInt(dims[0]) || 2;
                                        rows = parseInt(dims[1]) || 1;
                                    }

                                    return (
                                        <div key={gid} className="flex flex-col items-center">
                                            <div className="mb-4 flex items-center gap-3">
                                                <div className="h-px w-12 bg-slate-700"></div>
                                                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                                                    {gid === 'un-synced' ? 'Ecrane Individuale' : `Grup: ${sample.sync_group_name || gid.substring(0, 8)}`}
                                                </span>
                                                <div className="h-px w-12 bg-slate-700"></div>
                                            </div>

                                            <div
                                                className="grid gap-1 bg-black p-1 rounded-2xl shadow-2xl border border-slate-800 w-full"
                                                style={{
                                                    gridTemplateColumns: `repeat(${cols}, 1fr)`
                                                }}
                                            >
                                                {groupScreens.map(screen => {
                                                    return (
                                                        <div
                                                            key={screen.id}
                                                            className="relative aspect-video bg-black overflow-hidden group cursor-pointer border border-white/5"
                                                            onClick={() => {
                                                                setSelectedScreen(screen);
                                                                setShowFullscreen(true);
                                                            }}
                                                            ref={container => {
                                                                if (!container) return;
                                                                if (!container.dataset.observed) {
                                                                    container.dataset.observed = 'true';
                                                                    const ro = new ResizeObserver(() => {
                                                                        const iframe = container.querySelector('iframe');
                                                                        if (iframe) {
                                                                            const scale = container.offsetWidth / 1920;
                                                                            iframe.style.transform = `scale(${scale})`;
                                                                        }
                                                                    });
                                                                    ro.observe(container);
                                                                }
                                                            }}
                                                        >
                                                            <iframe
                                                                src={`/display/${screen.slug}?preview=true`}
                                                                title={screen.name}
                                                                className="absolute inset-0 border-0 w-[1920px] h-[1080px]"
                                                                style={{
                                                                    pointerEvents: 'none',
                                                                    transformOrigin: 'top left'
                                                                }}
                                                            />
                                                            <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors z-10"></div>
                                                            {screen.client_app && (
                                                                <div className="absolute top-1.5 left-1.5 z-20">
                                                                    <ClientAppBadge screen={screen} compact showSlide={false} />
                                                                </div>
                                                            )}
                                                            {canControlRemote && (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setRemoteScreen(screen);
                                                                    }}
                                                                    className="absolute top-1.5 right-1.5 z-20 p-1.5 rounded-full bg-indigo-600/90 hover:bg-indigo-600 text-white shadow-sm opacity-90 group-hover:opacity-100 transition-opacity"
                                                                    title="Telecomandă Live"
                                                                    aria-label="Telecomandă Live"
                                                                >
                                                                    <RemoteControlIcon className="w-3.5 h-3.5" />
                                                                </button>
                                                            )}
                                                            <div className="absolute bottom-1 left-1 z-20 opacity-60 group-hover:opacity-100 transition-opacity">
                                                                <span className="text-[9px] font-bold text-white px-1 bg-black/60 rounded">
                                                                    {screen.name}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                });
                            })()
                        ) : filteredScreens.map((screen, idx) => (
                            <div
                                key={screen.id}
                                className="glass-card rounded-3xl p-4 cursor-pointer hover:shadow-xl transition-all"
                                style={{
                                    borderLeft: screen.sync_group ? `4px solid ${getSyncGroupColor(screen.sync_group)}` : undefined,
                                }}
                                onClick={() => {
                                    setSelectedScreen(screen);
                                    setShowFullscreen(true);
                                }}
                            >
                                {/* REAL TV / MEDIA STATION STATE PREVIEW */}
                                <div className="relative aspect-video bg-slate-950 rounded-2xl overflow-hidden mb-3">
                                    {(() => {
                                        const tv = getTvTelemetrySummary(screen);
                                        if (!tv.isLive || tv.hasTelemetry) {
                                            return <ScreenLiveSurface screen={screen} showFallbackThumb={false} compact />;
                                        }
                                        return idx < mountedCount ? (
                                            <>
                                                <iframe
                                                    src={`/display/${screen.slug}?preview=true`}
                                                    title={screen.name}
                                                    className="absolute inset-0 border-0 w-full h-full"
                                                    style={{ pointerEvents: 'none' }}
                                                />
                                                <span className="absolute bottom-1.5 left-1.5 z-20 px-1.5 py-0.5 rounded bg-black/75 text-[9px] text-slate-200">
                                                    Simulare link (fără telemetrie)
                                                </span>
                                            </>
                                        ) : (
                                            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                                                Se încarcă previzualizarea...
                                            </div>
                                        );
                                    })()}
                                    <div className="absolute top-2 right-2 bg-black/70 p-1.5 rounded-full z-20">
                                        <Maximize2 className="w-4 h-4 text-white" />
                                    </div>
                                    <div className="absolute top-2 left-2 z-20">
                                        {(() => {
                                            const live = getScreenLiveness(screen);
                                            if (live.state === 'stalled') {
                                                return (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 shadow-sm">
                                                        <Circle className="w-2 h-2 fill-current" />
                                                        fără semnal
                                                    </span>
                                                );
                                            }
                                            return (
                                                <span className={live.state === 'live' ? 'status-active' : 'status-offline'}>
                                                    <Circle className="w-2 h-2 fill-current" />
                                                    {live.state === 'live' ? 'online' : 'offline'}
                                                </span>
                                            );
                                        })()}
                                    </div>
                                </div>
                                {layoutMode === 'grid' && (
                                    <>
                                        <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                                            <h3 className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2 min-w-0">
                                                <Monitor className="w-4 h-4 shrink-0" />
                                                <span className="truncate">{screen.name}</span>
                                            </h3>
                                            {canControlRemote && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setRemoteScreen(screen);
                                                    }}
                                                    className="p-2 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-600 border border-indigo-200/80 dark:bg-indigo-950/70 dark:hover:bg-indigo-900/70 dark:text-indigo-300 dark:border-indigo-800/70 transition-colors shrink-0"
                                                    title="Telecomandă Live"
                                                    aria-label="Telecomandă Live"
                                                    data-testid={`live-preview-remote-${screen.id}`}
                                                >
                                                    <RemoteControlIcon className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                        <div className="mb-2">
                                            <ClientAppBadge screen={screen} showFallback />
                                        </div>
                                        <div className="space-y-1.5 text-sm">
                                            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                                                <MapPin className="w-3.5 h-3.5" />
                                                <span>{getLocationName(screen.location_id)}</span>
                                            </div>
                                            {screen.currentContent && (
                                                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                                                    {getContentIcon(screen.currentContent)}
                                                    <span className="truncate">{screen.currentContent.name}</span>
                                                </div>
                                            )}
                                            {screen.sync_group && (
                                                <div className="flex items-center gap-2">
                                                    <div
                                                        className="w-3 h-3 rounded-full"
                                                        style={{ backgroundColor: getSyncGroupColor(screen.sync_group) }}
                                                    />
                                                    <span className="text-xs text-slate-500 dark:text-slate-400">
                                                        Sync: {screen.sync_group.substring(0, 8)}...
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {filteredScreens.length === 0 && layoutMode !== 'simulare' && (
                    <div className="glass-card p-12 text-center">
                        <Monitor className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                        <h3 className="text-xl font-semibold text-slate-700 dark:text-slate-300 mb-2">
                            Niciun ecran găsit
                        </h3>
                        <p className="text-slate-500 dark:text-slate-400">
                            Ajustează filtrele pentru a vedea ecranele.
                        </p>
                    </div>
                )}
            </div>

            {/* Fullscreen Preview Dialog */}
            <Dialog open={showFullscreen} onOpenChange={setShowFullscreen}>
                <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden">
                    <DialogHeader>
                        <div className="flex items-center justify-between gap-3 pr-8">
                            <DialogTitle className="flex items-center gap-2 min-w-0">
                                <Monitor className="w-5 h-5 shrink-0" />
                                <span className="truncate">{selectedScreen?.name}</span>
                            </DialogTitle>
                            {canControlRemote && selectedScreen && (
                                <button
                                    type="button"
                                    onClick={() => setRemoteScreen(selectedScreen)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shrink-0"
                                >
                                    <RemoteIcon className="w-3.5 h-3.5" />
                                    <span>Telecomandă Live</span>
                                </button>
                            )}
                        </div>
                        <DialogDescription className="sr-only">Previzualizare ecran fullscreen</DialogDescription>
                    </DialogHeader>

                    {selectedScreen && (
                        <div className="space-y-4">
                            {/* Large REAL TV State Preview */}
                            <div className="aspect-video bg-slate-950 rounded-lg overflow-hidden">
                                {(() => {
                                    const tv = getTvTelemetrySummary(selectedScreen);
                                    if (!tv.isLive || tv.hasTelemetry) {
                                        return <ScreenLiveSurface screen={selectedScreen} showFallbackThumb={false} />;
                                    }
                                    return (
                                        <iframe
                                            src={`/display/${selectedScreen.slug}?preview=true`}
                                            title={selectedScreen.name}
                                            className="w-full h-full border-0"
                                            style={{
                                                transform: 'scale(1)',
                                                transformOrigin: 'top left',
                                            }}
                                        />
                                    );
                                })()}
                            </div>

                            {/* Screen Details */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="glass-card p-4">
                                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">Locație</p>
                                    <p className="font-medium text-slate-800 dark:text-slate-200">
                                        {getLocationName(selectedScreen.location_id)}
                                    </p>
                                </div>

                                <div className="glass-card p-4">
                                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">Status</p>
                                    {(() => {
                                        const live = getScreenLiveness(selectedScreen);
                                        if (live.state === 'stalled') {
                                            return (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                                    fără semnal
                                                </span>
                                            );
                                        }
                                        return (
                                            <span className={live.state === 'live' ? 'status-active' : 'status-offline'}>
                                                {live.state === 'live' ? 'online' : 'offline'}
                                            </span>
                                        );
                                    })()}
                                </div>

                                {selectedScreen.currentContent && (
                                    <div className="glass-card p-4">
                                        <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">Conținut Curent</p>
                                        <p className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                                            {getContentIcon(selectedScreen.currentContent)}
                                            {selectedScreen.currentContent.name}
                                        </p>
                                    </div>
                                )}

                                {selectedScreen.sync_group && (
                                    <div className="glass-card rounded-2xl p-4">
                                        <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">Grup Sincronizare</p>
                                        <div className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                                            <div
                                                className="w-3 h-3 rounded-full"
                                                style={{ backgroundColor: getSyncGroupColor(selectedScreen.sync_group) }}
                                            />
                                            {selectedScreen.sync_group}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </DashboardLayout >
    );
};
