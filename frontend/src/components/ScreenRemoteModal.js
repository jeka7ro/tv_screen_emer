import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  Tv,
  Wifi,
  WifiOff,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  RotateCw,
  Undo2,
  Search,
  Copy,
  Check,
  Film,
  Image as ImageIcon,
  Globe,
  ListVideo,
  Radio,
  Monitor,
  Loader2,
  Sparkles,
  AlertTriangle,
  Clock,
  Power,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import api from '../utils/api';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || '';

export const resolveMediaUrl = (url) => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return url.startsWith('/') ? `${BACKEND_URL}${url}` : url;
};

export const isVideoAsset = (url) => {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);
};

export const RemoteControlIcon = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="6" y="2" width="12" height="20" rx="3" />
    <circle cx="12" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="12" cy="11.5" r="2.3" />
    <circle cx="9.8" cy="16.8" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="14.2" cy="16.8" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

export const formatClientAppShort = (app, info = null) => {
  const ua = info?.user_agent || '';
  if (/media station x/i.test(app || '') || info?.msx_mode || /WebAppManager/i.test(ua)) {
    return 'Media Station X';
  }
  if (!app) return '';
  if (/webos/i.test(app)) return 'LG webOS';
  if (/tizen/i.test(app)) return 'Samsung Tizen';
  return app;
};

export const formatAgeShort = (ageSec) => {
  if (ageSec === null || ageSec === undefined) return '';
  if (ageSec < 60) return `${ageSec}s`;
  if (ageSec < 3600) return `${Math.floor(ageSec / 60)}m`;
  return `${Math.floor(ageSec / 3600)}h`;
};

export const getScreenLiveness = (screen, nowMs = Date.now()) => {
  if (!screen) return { state: 'offline', ageSec: null, label: 'OFFLINE', lastTimeStr: null };
  const laMs = screen.last_active ? new Date(screen.last_active).getTime() : 0;
  const ageSec = laMs > 0 && !Number.isNaN(laMs) ? Math.max(0, Math.floor((nowMs - laMs) / 1000)) : null;
  const lastTimeStr =
    laMs > 0 && !Number.isNaN(laMs)
      ? new Date(laMs).toLocaleTimeString('ro-RO', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : null;
  const isDbOnline = screen.status === 'online' || screen.status === 'active';
  const hasFastHeartbeat = Boolean(screen.client_app) || Boolean(screen.client_info?.last_telemetry_at);
  const offlineCutoffSec = hasFastHeartbeat ? 180 : 1200;
  const stalledCutoffSec = hasFastHeartbeat ? 65 : 150;

  if (!isDbOnline || (ageSec !== null && ageSec > offlineCutoffSec)) {
    return { state: 'offline', ageSec, label: 'OFFLINE', lastTimeStr };
  }
  if (ageSec !== null && ageSec > stalledCutoffSec) {
    return {
      state: 'stalled',
      ageSec,
      label: `FĂRĂ SEMNAL (${formatAgeShort(ageSec)})`,
      lastTimeStr,
    };
  }
  return {
    state: 'live',
    ageSec,
    label: ageSec !== null ? `LIVE · ${formatAgeShort(ageSec)}` : 'ONLINE',
    lastTimeStr,
  };
};

export const getTvTelemetrySummary = (screen, nowMs = Date.now()) => {
  const liveness = getScreenLiveness(screen, nowMs);
  const info = screen?.client_info || {};
  const isLive = liveness.state === 'live';
  const isStalled = liveness.state === 'stalled';
  const hasTelemetry = Boolean(info.active_slide_title || info.last_telemetry_at || screen?.client_app);
  const diag = String(info.diag || '');
  const renderStatus = String(info.render_status || '');
  const isBlackLoading = isLive && (renderStatus === 'black_loading' || /\brs=black_loading\b/.test(diag) || /\b(hid=true)\b/.test(diag));
  const isConfirmedLive = isLive && hasTelemetry && Boolean(info.active_slide_title) && !isBlackLoading;
  const activeIdx = isLive && hasTelemetry && Number.isInteger(info.active_slide_index) ? info.active_slide_index : null;
  const slidesTotal = isLive && hasTelemetry && Number.isInteger(info.slides_total) && info.slides_total > 0 ? info.slides_total : null;
  const liveMediaUrl = isConfirmedLive && info.active_slide_url ? resolveMediaUrl(info.active_slide_url) : '';
  const engineLabel = /\beng=mp4\b/.test(diag)
    ? 'MP4 24fps'
    : /\beng=slides\b/.test(diag)
    ? 'Slide HTML'
    : '';
  return {
    liveness,
    info,
    isLive,
    isStalled,
    hasTelemetry,
    isBlackLoading,
    isConfirmedLive,
    activeIdx,
    slidesTotal,
    liveMediaUrl,
    engineLabel,
  };
};

export const ScreenLiveSurface = ({
  screen,
  fallbackThumb = '',
  fallbackIsVideo = false,
  showFallbackThumb = false,
  compact = false,
  className = '',
}) => {
  const tv = getTvTelemetrySummary(screen);
  const { liveness, info, isLive, isStalled, isBlackLoading, isConfirmedLive, activeIdx, slidesTotal, liveMediaUrl } = tv;
  const resolvedFallback = fallbackThumb ? resolveMediaUrl(fallbackThumb) : '';

  if (!isLive) {
    return (
      <div className={`relative w-full h-full bg-slate-950 flex flex-col items-center justify-center text-center px-3 select-none ${className}`}>
        <WifiOff className={`${compact ? 'w-5 h-5' : 'w-7 h-7'} ${isStalled ? 'text-amber-400' : 'text-rose-400'} mb-1.5`} />
        <span className={`font-black uppercase tracking-wider text-white ${compact ? 'text-[10px]' : 'text-xs'}`}>
          {isStalled ? 'Semnal oprit' : 'TV Offline'}
        </span>
        {liveness.ageSec !== null && (
          <span className="text-[10px] text-slate-400 tabular-nums mt-0.5">
            {isStalled ? `Fără ping de ${formatAgeShort(liveness.ageSec)}` : `Oprit de ${formatAgeShort(liveness.ageSec)}`}
          </span>
        )}
      </div>
    );
  }

  if (isBlackLoading) {
    return (
      <div className={`relative w-full h-full bg-slate-950 flex flex-col items-center justify-center text-center px-3 select-none ${className}`}>
        <AlertTriangle className={`${compact ? 'w-5 h-5' : 'w-7 h-7'} text-amber-400 mb-1.5`} />
        <span className={`font-bold uppercase tracking-wider text-amber-300 ${compact ? 'text-[10px]' : 'text-xs'}`}>
          Ecran negru / Încărcare
        </span>
        <span className="text-[10px] text-slate-400 mt-0.5">Raportat de player</span>
      </div>
    );
  }

  if (liveMediaUrl) {
    const isVid = isVideoAsset(liveMediaUrl);
    return (
      <div className={`relative w-full h-full bg-slate-950 overflow-hidden ${className}`}>
        {isVid ? (
          <video src={liveMediaUrl} muted autoPlay loop playsInline className="w-full h-full object-cover" />
        ) : (
          <img src={liveMediaUrl} alt={info.active_slide_title || screen?.name || 'TV'} className="w-full h-full object-cover" />
        )}
        {activeIdx !== null && slidesTotal > 0 && (
          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-bold tabular-nums backdrop-blur-sm">
            {activeIdx + 1} / {slidesTotal}
          </span>
        )}
      </div>
    );
  }

  if (showFallbackThumb && resolvedFallback) {
    return (
      <div className={`relative w-full h-full bg-slate-900 overflow-hidden ${className}`}>
        {fallbackIsVideo || isVideoAsset(resolvedFallback) ? (
          <video src={resolvedFallback} muted autoPlay loop playsInline className="w-full h-full object-cover opacity-85" />
        ) : (
          <img src={resolvedFallback} alt={screen?.name || 'TV'} className="w-full h-full object-cover opacity-85" />
        )}
        <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-semibold text-slate-200">
          {isConfirmedLive ? 'Raportat live' : 'Playlist (fără telemetrie)'}
        </span>
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full bg-slate-900 flex flex-col items-center justify-center text-center px-3 select-none ${className}`}>
      <Monitor className={`${compact ? 'w-5 h-5' : 'w-6 h-6'} text-slate-400 mb-1.5`} />
      <span className="text-[11px] font-semibold text-slate-300">
        {isConfirmedLive ? (info.active_slide_title || 'Redare activă') : 'Fără telemetrie vizuală'}
      </span>
      {!isConfirmedLive && (
        <span className="text-[10px] text-slate-500 mt-0.5">Player-ul nu raportează imaginea</span>
      )}
    </div>
  );
};

export const ClientAppBadge = ({ screen, compact = false, showSlide = true, showFallback = false }) => {
  if (!screen) return null;
  const tv = getTvTelemetrySummary(screen);
  const { info, liveness, isLive, isBlackLoading, isConfirmedLive, activeIdx, slidesTotal } = tv;
  const appLabel = formatClientAppShort(screen.client_app, info);
  const hasTelemetry = Boolean(appLabel || screen.ws_connected || info.active_slide_title);
  const isBrasovSlug = /^smbv/i.test(screen.slug || '');

  if (!hasTelemetry && !showFallback && liveness.state !== 'stalled') return null;

  const isMsx = /media station x/i.test(appLabel || '') || Boolean(info.msx_mode);

  return (
    <div className={`flex flex-col gap-1 min-w-0 ${compact ? '' : 'w-full'}`}>
      <div className="flex items-center flex-wrap gap-1.5 min-w-0">
        {liveness.state === 'stalled' && (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300/90 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/70"
            title={`TV-ul nu mai trimite semnal din ${liveness.lastTimeStr || 'peste 2.5m'}`}
          >
            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
            <span>Fără semnal {formatAgeShort(liveness.ageSec)}</span>
          </span>
        )}
        {appLabel ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-tight border ${
              isMsx
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70'
                : 'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70'
            }`}
            title={`Client TV: ${appLabel || screen.client_app}${info.viewport ? ` · ${info.viewport}` : ''}`}
          >
            {isMsx ? <Tv className="w-3 h-3 shrink-0" /> : <Monitor className="w-3 h-3 shrink-0" />}
            <span className="truncate max-w-[130px]">{appLabel}</span>
          </span>
        ) : showFallback ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-tight border ${
              isBrasovSlug
                ? 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
                : 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700/70'
            }`}
            title={
              isBrasovSlug
                ? 'TV-ul rulează versiunea anterioară; va raporta Media Station X / WebSocket după reîncărcare pe TV'
                : 'Player standard'
            }
          >
            <Monitor className="w-3 h-3 shrink-0" />
            <span className="truncate">{isBrasovSlug ? 'Așteaptă refresh TV/MSX' : 'Player clasic'}</span>
          </span>
        ) : null}

        {screen.ws_connected && (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70"
            title="Conexiune WebSocket instant activă"
          >
            <Radio className="w-2.5 h-2.5 shrink-0 animate-pulse" />
            <span>WS</span>
          </span>
        )}
        {isLive && info.paused && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
            <Pause className="w-2.5 h-2.5 shrink-0" />
            <span>Pauză</span>
          </span>
        )}
        {isLive && info.is_override && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70">
            <Sparkles className="w-2.5 h-2.5 shrink-0" />
            <span>Remote</span>
          </span>
        )}
      </div>

      {showSlide && isLive && isBlackLoading && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400 min-w-0">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span className="truncate font-medium">Ecran negru / Încărcare în MSX</span>
        </div>
      )}
      {showSlide && isConfirmedLive && (info.active_slide_title || info.active_playlist) && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 min-w-0">
          <Play className="w-3 h-3 text-emerald-500 shrink-0 fill-current" />
          <span className="truncate font-medium">
            {info.active_slide_title || info.active_playlist}
          </span>
          {activeIdx !== null && slidesTotal > 0 && (
            <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
              {activeIdx + 1}/{slidesTotal}
            </span>
          )}
        </div>
      )}
      {showSlide && !isLive && info.active_slide_title && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 min-w-0">
          <Clock className="w-3 h-3 shrink-0" />
          <span className="truncate">
            Ultimul: {info.active_slide_title}
          </span>
        </div>
      )}
    </div>
  );
};

export const ScreenRemoteModal = ({ screen: initialScreen, open, onOpenChange, onUpdated }) => {
  const [liveScreen, setLiveScreen] = useState(initialScreen || null);
  const [displayData, setDisplayData] = useState(null);
  const [screenZones, setScreenZones] = useState([]);
  const [orgPlaylists, setOrgPlaylists] = useState([]);
  const [activeTab, setActiveTab] = useState('slides');
  const [mediaLoading, setMediaLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sendingKey, setSendingKey] = useState(null);
  const [copiedMsx, setCopiedMsx] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setLiveScreen(initialScreen || null);
  }, [initialScreen]);

  const screenId = initialScreen?.id;
  const screenSlug = (liveScreen || initialScreen)?.slug;
  const screenOrgId = (liveScreen || initialScreen)?.organization_id || 'default_sushimaster';

  const refreshScreen = useCallback(async () => {
    if (!screenId) return;
    setNowMs(Date.now());
    try {
      const res = await api.get(`/screens/${screenId}`);
      if (res.data) setLiveScreen(res.data);
    } catch (e) {
      // keep existing snapshot on transient poll errors
    }
  }, [screenId]);

  useEffect(() => {
    if (!open || !screenId) return;
    refreshScreen();
    const pollTimer = setInterval(() => {
      if (!document.hidden) refreshScreen();
    }, 3500);
    const clockTimer = setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 1000);
    return () => {
      clearInterval(pollTimer);
      clearInterval(clockTimer);
    };
  }, [open, screenId, refreshScreen]);

  useEffect(() => {
    if (!open || !screenId || !screenSlug) return;
    let cancelled = false;
    setMediaLoading(true);
    setSearchQuery('');
    setActiveTab('slides');
    Promise.all([
      api.get(`/display/${screenSlug}`).catch(() => ({ data: null })),
      api.get(`/screen-zones/${screenId}`).catch(() => ({ data: [] })),
      api.get('/playlists', { params: { org_id: screenOrgId } }).catch(() => ({ data: [] })),
    ])
      .then(([dispRes, zonesRes, playlistsRes]) => {
        if (cancelled) return;
        setDisplayData(dispRes?.data || null);
        setScreenZones(Array.isArray(zonesRes?.data) ? zonesRes.data : []);
        setOrgPlaylists(Array.isArray(playlistsRes?.data) ? playlistsRes.data : []);
      })
      .finally(() => {
        if (!cancelled) setMediaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, screenId, screenSlug, screenOrgId]);

  const scr = liveScreen || initialScreen;
  const info = scr?.client_info || {};
  const canDownloadKioskKit = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem('user') || 'null');
      return Boolean(u && (u.role === 'admin' || u.is_super_admin));
    } catch {
      return false;
    }
  }, []);
  const liveness = getScreenLiveness(scr, nowMs);
  const msxParamUrl = scr?.slug ? `https://smr.onl/msx/${scr.slug}` : '';

  // Strictly build slides ONLY from what is assigned / running on THIS screen's playlist/zones
  const { activePlaylistName, activePlaylistId, screenSlides, isSingleContentOnly } = useMemo(() => {
    const zones = displayData?.zones_config || [];
    const slides = [];
    let plName = '';
    let plId = '';
    let singleOnly = true;

    for (const z of zones) {
      if (z?.playlist) {
        plName = plName || z.playlist.name || 'Playlist';
        plId = plId || z.playlist.id || z.playlist_id || '';
        const pItems = z.playlist.content_items || [];
        if (pItems.length > 0) singleOnly = false;
        pItems.forEach((ci, idx) => {
          slides.push({
            id: ci.id || ci.content_id || `slide-${idx}`,
            idx,
            title: ci.title || `Slide ${idx + 1}`,
            type: (ci.type || 'image').toLowerCase(),
            file_url: ci.file_url || '',
            thumbnail_url: ci.thumbnail_url || '',
            duration: Number(ci.duration_override || ci.duration || 10),
          });
        });
      }
      if (z?.content && z.content.file_url) {
        plName = plName || z.content.title || 'Conținut activ';
        slides.push({
          id: z.content.id || z.content_id || 'single-0',
          idx: slides.length,
          title: z.content.title || 'Conținut',
          type: (z.content.type || 'image').toLowerCase(),
          file_url: z.content.file_url,
          thumbnail_url: z.content.thumbnail_url || '',
          duration: Number(z.content.duration || 10),
        });
      }
    }

    return {
      activePlaylistName: plName || (displayData?.happy_hour_active?.name ? `Happy Hour: ${displayData.happy_hour_active.name}` : ''),
      activePlaylistId: plId,
      screenSlides: slides,
      isSingleContentOnly: singleOnly && slides.length <= 1,
    };
  }, [displayData]);

  // Strictly build playlists linked to THIS screen (zones + screen_ids + active display playlist)
  const assignedPlaylists = useMemo(() => {
    const zonePlIds = new Set(
      (screenZones || []).map((z) => z?.playlist_id).filter(Boolean)
    );
    if (activePlaylistId) zonePlIds.add(activePlaylistId);

    const matched = (orgPlaylists || []).filter((pl) => {
      if (!pl || !pl.id) return false;
      if (zonePlIds.has(pl.id)) return true;
      if (Array.isArray(pl.screen_ids) && pl.screen_ids.includes(screenId)) return true;
      return false;
    });

    // Ensure active display playlist is always listed even if orgPlaylists lagged
    const z0Pl = (displayData?.zones_config || []).find((z) => z?.playlist)?.playlist;
    if (z0Pl && z0Pl.id && !matched.some((p) => p.id === z0Pl.id)) {
      matched.unshift({
        id: z0Pl.id,
        name: z0Pl.name || activePlaylistName || 'Playlist Activ',
        items: z0Pl.content_items || [],
        is_scheduled: false,
      });
    }
    return matched;
  }, [orgPlaylists, screenZones, screenId, activePlaylistId, displayData, activePlaylistName]);

  const filteredSlides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return screenSlides;
    return screenSlides.filter(
      (s) =>
        (s.title || '').toLowerCase().includes(q) ||
        (s.type || '').toLowerCase().includes(q)
    );
  }, [screenSlides, searchQuery]);

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return assignedPlaylists;
    return assignedPlaylists.filter((p) => (p.name || '').toLowerCase().includes(q));
  }, [assignedPlaylists, searchQuery]);

  // Strictly reflect confirmed real telemetry from TV/MSX — never fabricate preview from server clock when offline/unconfirmed
  const tvState = getTvTelemetrySummary(scr, nowMs);
  const { isLive, isStalled, hasTelemetry: hasTvTelemetry, isBlackLoading, isConfirmedLive, activeIdx: displayedSlideIdx, engineLabel } = tvState;

  const displayedTitle = !isLive
    ? isStalled
      ? `Semnal întrerupt (${formatAgeShort(liveness.ageSec)})`
      : 'TV offline / oprit'
    : isBlackLoading
    ? 'Ecran negru / Încărcare în player'
    : isConfirmedLive
    ? info.active_slide_title
    : hasTvTelemetry
    ? info.active_playlist || 'Conectat (fără slide raportat)'
    : 'Player fără telemetrie live';

  const displayedPlaylistLabel = info.active_playlist || activePlaylistName || '—';

  const sendCommand = async (action, extra = {}, keyOverride = null) => {
    if (!scr?.id || sendingKey) return;
    const opKey = keyOverride || action;
    setSendingKey(opKey);
    try {
      const res = await api.post(`/screens/${scr.id}/remote-command`, {
        action,
        ...extra,
      });
      const wsDelivered = Number(res.data?.ws_delivered || 0);
      toast.success(
        wsDelivered > 0
          ? 'Comandă livrată instant pe TV (WebSocket)'
          : scr.client_app
          ? 'Comandă salvată (se aplică la următorul heartbeat TV)'
          : 'Comandă salvată — TV-ul va răspunde după ce reîncarcă versiunea v2'
      );
      await refreshScreen();
      setTimeout(() => {
        refreshScreen();
        if (onUpdated) onUpdated();
      }, 650);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Eroare la trimiterea comenzii către TV');
    } finally {
      setSendingKey(null);
    }
  };

  const sendLgBridgeCommand = async (action) => {
    if (!scr?.id || sendingKey) return;
    const opKey = `lg_${action}`;
    setSendingKey(opKey);
    try {
      const res = await api.post(`/screens/${scr.id}/lg-bridge-command`, { action });
      toast.success(res.data?.message || 'Comandă fizică trimisă spre Kiosk PC');
      await refreshScreen();
      setTimeout(() => {
        refreshScreen();
        if (onUpdated) onUpdated();
      }, 800);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Eroare la comanda LG Kiosk Bridge');
    } finally {
      setSendingKey(null);
    }
  };

  const handleDownloadKioskKit = async () => {
    if (sendingKey) return;
    setSendingKey('download_kit');
    try {
      const res = await api.get('/brasov-bridge/download-kit', { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/zip' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LgTvKeepAlive.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Kit Kiosk (.zip) descărcat cu token preconfigurat');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Doar Adminul poate descărca kit-ul Kiosk');
    } finally {
      setSendingKey(null);
    }
  };

  const handleCopyMsx = () => {
    if (!msxParamUrl) return;
    navigator.clipboard.writeText(msxParamUrl);
    setCopiedMsx(true);
    toast.success('Parametrul Media Station X a fost copiat');
    setTimeout(() => setCopiedMsx(false), 1800);
  };

  if (!scr) return null;

  const formattedTelemetryTime = info.last_telemetry_at
    ? new Date(info.last_telemetry_at).toLocaleTimeString('ro-RO', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const showSearch =
    (activeTab === 'slides' ? screenSlides.length > 5 : assignedPlaylists.length > 5) ||
    Boolean(searchQuery);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto overscroll-contain p-0 gap-0">
        {/* Top Header */}
        <DialogHeader className="px-5 sm:px-6 pt-5 pb-4 pr-14 border-b border-slate-200/80 dark:border-slate-800 text-left space-y-2">
          <div className="flex items-center flex-wrap gap-2.5 min-w-0">
            <div className="p-2 rounded-2xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200/60 dark:border-brand-800/60 text-brand-600 dark:text-brand-400 shrink-0">
              <Tv className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                Telecomandă Live — {scr.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                Stare reală semnal TV, conținut din playlist-ul ecranului și control remote ({scr.slug})
              </DialogDescription>
            </div>
          </div>

          {/* Honest Telemetry Status Pills */}
          <div className="flex items-center flex-wrap gap-1.5 pt-1">
            {liveness.state === 'live' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {liveness.label}
              </span>
            ) : liveness.state === 'stalled' ? (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border bg-amber-100 text-amber-800 border-amber-300/90 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/70 tabular-nums"
                title={`Fără heartbeat nou din ${liveness.lastTimeStr || '-'}`}
              >
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {liveness.label}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                OFFLINE
              </span>
            )}

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                scr.ws_connected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                  : scr.client_app
                  ? 'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70'
                  : 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              {scr.ws_connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {scr.ws_connected
                ? 'WS Instant'
                : scr.client_app
                ? 'Heartbeat 20s'
                : 'Player vechi (fără WS)'}
            </span>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70">
              <Monitor className="w-3 h-3" />
              {formatClientAppShort(scr.client_app, info) || 'Așteaptă refresh pe TV'}
            </span>

            {info.viewport && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 tabular-nums">
                {info.viewport}
              </span>
            )}

            {msxParamUrl && (
              <button
                type="button"
                onClick={handleCopyMsx}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors"
                title={`Copiază parametrul MSX: ${msxParamUrl}`}
              >
                {copiedMsx ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>MSX: smr.onl/msx/{scr.slug}</span>
              </button>
            )}
          </div>
        </DialogHeader>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5">
          {/* Stalled signal warning banner when DB says 20m window online, yet TV actually stopped */}
          {liveness.state === 'stalled' && (
            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  Televizorul nu mai trimite semnal live din {liveness.lastTimeStr} (acum {formatAgeShort(liveness.ageSec)}).
                </p>
                <p className="text-amber-800/90 dark:text-amber-300/90">
                  Posibil ecran intrat în sleep, oprit sau ieșit din Media Station X / browser.
                </p>
              </div>
            </div>
          )}

          {/* Real TV / Media Station X Display Card */}
          <div className="rounded-3xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 p-4 flex flex-col sm:flex-row gap-4">
            <div className="relative w-full sm:w-48 aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/50 dark:border-slate-700 shrink-0">
              <ScreenLiveSurface screen={scr} showFallbackThumb={false} />
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      !isLive
                        ? 'text-rose-500 dark:text-rose-400'
                        : isBlackLoading
                        ? 'text-amber-600 dark:text-amber-400'
                        : isConfirmedLive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {!isLive
                      ? isStalled
                        ? 'Semnal oprit — nu confirmă redarea'
                        : 'TV offline — nu afișează'
                      : isBlackLoading
                      ? 'Raportat din player: ecran negru'
                      : isConfirmedLive
                      ? 'Raportat live din Media Station / TV'
                      : 'Online — fără telemetrie conținut'}
                  </span>
                  {isConfirmedLive && engineLabel && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70">
                      {engineLabel}
                    </span>
                  )}
                  {!scr.client_app && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100/90 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                      Player clasic (fără telemetrie)
                    </span>
                  )}
                  {isLive && info.is_override && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300">
                      <Sparkles className="w-2.5 h-2.5" />
                      Override manual
                    </span>
                  )}
                  {isLive && info.paused && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300">
                      <Pause className="w-2.5 h-2.5" />
                      În pauză
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {displayedTitle}
                </h3>
                {!isLive && info.active_slide_title ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Ultimul slide înainte de oprire: <span className="font-medium text-slate-600 dark:text-slate-300">{info.active_slide_title}</span> ({displayedPlaylistLabel})
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Playlist: <span className="font-semibold text-slate-700 dark:text-slate-200">{displayedPlaylistLabel}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center flex-wrap justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 shrink-0" />
                  {liveness.lastTimeStr
                    ? `Ultimul semnal TV: ${liveness.lastTimeStr} (${formatAgeShort(liveness.ageSec)})`
                    : formattedTelemetryTime
                    ? `Telemetrie: ${formattedTelemetryTime}`
                    : 'Niciun semnal înregistrat'}
                </span>
                {scr.remote_command?.action && (
                  <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                    Ultima comandă: {scr.remote_command.action}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => sendCommand('prev')}
              disabled={Boolean(sendingKey)}
              className="flex-1 min-w-[100px] min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-all disabled:opacity-50 touch-manipulation"
            >
              {sendingKey === 'prev' ? <Loader2 className="w-4 h-4 animate-spin" /> : <SkipBack className="w-4 h-4" />}
              <span>Anterior</span>
            </button>

            <button
              type="button"
              onClick={() => sendCommand(info.paused ? 'resume' : 'pause')}
              disabled={Boolean(sendingKey)}
              className={`flex-1 min-w-[110px] min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold transition-all disabled:opacity-50 touch-manipulation ${
                info.paused
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                  : 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm'
              }`}
            >
              {sendingKey === 'pause' || sendingKey === 'resume' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : info.paused ? (
                <Play className="w-4 h-4 fill-current" />
              ) : (
                <Pause className="w-4 h-4 fill-current" />
              )}
              <span>{info.paused ? 'Continuă' : 'Pauză'}</span>
            </button>

            <button
              type="button"
              onClick={() => sendCommand('next')}
              disabled={Boolean(sendingKey)}
              className="flex-1 min-w-[100px] min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-all disabled:opacity-50 touch-manipulation"
            >
              {sendingKey === 'next' ? <Loader2 className="w-4 h-4 animate-spin" /> : <SkipForward className="w-4 h-4" />}
              <span>Următorul</span>
            </button>

            <button
              type="button"
              onClick={() => sendCommand('reload')}
              disabled={Boolean(sendingKey)}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-all disabled:opacity-50 touch-manipulation"
              title="Reîncarcă complet player-ul de pe TV"
            >
              {sendingKey === 'reload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCw className="w-4 h-4" />}
              <span>Reîncarcă</span>
            </button>

            {info.is_override && (
              <button
                type="button"
                onClick={() => sendCommand('clear_override')}
                disabled={Boolean(sendingKey)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50 touch-manipulation"
              >
                {sendingKey === 'clear_override' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Undo2 className="w-4 h-4" />}
                <span>Revino la Playlist</span>
              </button>
            )}
          </div>

          {(['smbv1', 'smbv2', 'smbv3'].includes((scr.slug || '').toLowerCase()) || Boolean(scr.lg_bridge_info?.bridge_host)) && (() => {
            const bridgeInfo = scr.lg_bridge_info || {};
            const bridgeTs = bridgeInfo.last_bridge_at ? new Date(bridgeInfo.last_bridge_at).getTime() : NaN;
            const bridgeAgeSec = Number.isFinite(bridgeTs) ? Math.max(0, Math.round((nowMs - bridgeTs) / 1000)) : null;
            const bridgeOnline = bridgeAgeSec !== null && bridgeAgeSec <= 120;
            const powerRaw = String(bridgeInfo.power_state || '');
            const powerLower = powerRaw.toLowerCase();
            const isPanelOn = bridgeOnline && bridgeInfo.reachable && powerLower === 'active';

            return (
              <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Control Fizic LG (Kiosk LAN)
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        bridgeOnline
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                          : 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {bridgeOnline
                        ? `Bridge ${bridgeInfo.bridge_host || 'Kiosk'} (${bridgeAgeSec}s)`
                        : 'Așteaptă agentul de pe Kiosk PC'}
                    </span>
                    {bridgeOnline && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          isPanelOn
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                            : 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70'
                        }`}
                      >
                        Panou TV: {powerRaw || (bridgeInfo.reachable ? 'conectat' : 'inaccesibil')}
                      </span>
                    )}
                    {bridgeInfo.foreground_app && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        App LG: {bridgeInfo.foreground_app}
                      </span>
                    )}
                  </div>
                  {canDownloadKioskKit && (
                    <button
                      type="button"
                      onClick={handleDownloadKioskKit}
                      disabled={Boolean(sendingKey)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
                      title="Descarcă LgTvKeepAlive.zip cu token preconfigurat pentru PC-ul Kiosk"
                    >
                      {sendingKey === 'download_kit' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                      <span>Descarcă Kit Kiosk (.zip)</span>
                    </button>
                  )}
                </div>

                {(bridgeInfo.ip || scr.lg_bridge_command?.action || bridgeInfo.last_error) && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    {bridgeInfo.ip && (
                      <span>
                        LAN TV: <strong className="text-slate-700 dark:text-slate-200">{bridgeInfo.ip}</strong>
                        {bridgeInfo.mac ? ` (${bridgeInfo.mac})` : ''}
                      </span>
                    )}
                    {scr.lg_bridge_command?.action && (
                      <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                        Comandă în coadă: {scr.lg_bridge_command.action}
                      </span>
                    )}
                    {bridgeInfo.last_error && (
                      <span className="text-rose-600 dark:text-rose-400 truncate max-w-md" title={bridgeInfo.last_error}>
                        Eroare LAN: {bridgeInfo.last_error}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => sendLgBridgeCommand('turn_on_screen')}
                    disabled={Boolean(sendingKey)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all disabled:opacity-50"
                  >
                    {sendingKey === 'lg_turn_on_screen' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                    <span>Aprinde / Trezire TV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => sendLgBridgeCommand('launch_msx')}
                    disabled={Boolean(sendingKey)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-all disabled:opacity-50"
                  >
                    {sendingKey === 'lg_launch_msx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Tv className="w-3.5 h-3.5" />}
                    <span>Deschide MSX</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => sendLgBridgeCommand('launch_browser')}
                    disabled={Boolean(sendingKey)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-all disabled:opacity-50"
                  >
                    {sendingKey === 'lg_launch_browser' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                    <span>Deschide Browser</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => sendLgBridgeCommand('nudge_awake')}
                    disabled={Boolean(sendingKey)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-all disabled:opacity-50"
                  >
                    {sendingKey === 'lg_nudge_awake' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>Ping Anti-Sleep</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Strictly Screen Playlist-Scoped Picker */}
          <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="inline-flex p-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 self-start">
                <button
                  type="button"
                  onClick={() => setActiveTab('slides')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all tabular-nums ${
                    activeTab === 'slides'
                      ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Slide-uri Playlist ({screenSlides.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('playlists')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all tabular-nums ${
                    activeTab === 'playlists'
                      ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Playlist-uri Ecran ({assignedPlaylists.length})
                </button>
              </div>

              {showSearch && (
                <div className="relative flex-1 sm:max-w-xs min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={activeTab === 'slides' ? 'Caută în playlist...' : 'Caută playlist...'}
                    className="w-full min-h-[44px] md:min-h-[38px] pl-10 pr-4 rounded-full bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                  />
                </div>
              )}
            </div>

            <div className="max-h-[260px] overflow-y-auto overscroll-contain space-y-2 pr-1">
              {mediaLoading ? (
                <div className="py-10 flex items-center justify-center text-slate-400 text-xs gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Se încarcă playlist-ul ecranului...</span>
                </div>
              ) : activeTab === 'slides' ? (
                filteredSlides.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Acest ecran nu are slide-uri asignate în playlist-ul activ.
                  </div>
                ) : (
                  filteredSlides.map((item) => {
                    const thumb = resolveMediaUrl(item.type === 'web' ? item.thumbnail_url : item.thumbnail_url || item.file_url);
                    const isBusy = sendingKey === `slide:${item.idx}`;
                    const isActiveNow = isConfirmedLive && displayedSlideIdx === item.idx;
                    const wasLastActive = !isLive && hasTvTelemetry && Number.isInteger(info.active_slide_index) && info.active_slide_index === item.idx;
                    return (
                      <div
                        key={`${item.id}-${item.idx}`}
                        className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-colors min-w-0 ${
                          isActiveNow
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
                            : 'bg-slate-50/80 dark:bg-slate-800/40 hover:bg-slate-100/90 dark:hover:bg-slate-800 border-slate-200/70 dark:border-slate-700/60'
                        }`}
                      >
                        <span className="w-6 text-center text-[11px] font-bold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                          #{item.idx + 1}
                        </span>
                        <div className="w-16 aspect-video rounded-xl overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center">
                          {thumb && !isVideoAsset(thumb) ? (
                            <img src={thumb} alt={item.title} className="w-full h-full object-cover" loading="lazy" />
                          ) : item.type === 'video' ? (
                            <Film className="w-4 h-4 text-slate-400" />
                          ) : item.type === 'web' ? (
                            <Globe className="w-4 h-4 text-sky-400" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {item.title}
                            </p>
                            {isActiveNow ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-300 shrink-0">
                                Activ
                              </span>
                            ) : wasLastActive ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300 shrink-0">
                                Ultimul
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            <span className="uppercase font-medium">{item.type}</span>
                            {item.duration ? <span>· {item.duration}s</span> : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            isSingleContentOnly || info.is_override
                              ? sendCommand('play_content', { content_id: item.id }, `slide:${item.idx}`)
                              : sendCommand('jump_slide', { index: item.idx }, `slide:${item.idx}`)
                          }
                          disabled={Boolean(sendingKey)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shadow-sm transition-all shrink-0 disabled:opacity-50 touch-manipulation"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                          <span>Redă slide</span>
                        </button>
                      </div>
                    );
                  })
                )
              ) : filteredPlaylists.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Niciun playlist asignat acestui ecran.
                </div>
              ) : (
                filteredPlaylists.map((pl) => {
                  const isBusy = sendingKey === `playlist:${pl.id}`;
                  const itemsCount = Array.isArray(pl.items) ? pl.items.length : 0;
                  const isCurrentPl = activePlaylistId === pl.id;
                  return (
                    <div
                      key={pl.id}
                      className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-colors min-w-0 ${
                        isCurrentPl
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
                          : 'bg-slate-50/80 dark:bg-slate-800/40 hover:bg-slate-100/90 dark:hover:bg-slate-800 border-slate-200/70 dark:border-slate-700/60'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200/70 dark:border-brand-800/70 text-brand-600 dark:text-brand-400 shrink-0 flex items-center justify-center">
                        <ListVideo className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {pl.name}
                          </p>
                          {isCurrentPl && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-300 shrink-0">
                              Asignat acum
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {itemsCount} {itemsCount === 1 ? 'element' : 'elemente'}
                          {pl.is_scheduled ? ' · Programat' : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => sendCommand('play_playlist', { playlist_id: pl.id }, `playlist:${pl.id}`)}
                        disabled={Boolean(sendingKey) || itemsCount === 0}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shadow-sm transition-all shrink-0 disabled:opacity-50 touch-manipulation"
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                        <span>Redă acum</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
