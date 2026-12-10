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
} from 'lucide-react';
import { toast } from 'sonner';
import api from '../utils/api';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || '';

const resolveMediaUrl = (url) => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return url.startsWith('/') ? `${BACKEND_URL}${url}` : url;
};

const isVideoAsset = (url) => {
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

export const formatClientAppShort = (app) => {
  if (!app) return '';
  if (/media station x/i.test(app)) return 'Media Station X';
  if (/webos/i.test(app)) return 'LG webOS';
  if (/tizen/i.test(app)) return 'Samsung Tizen';
  return app;
};

export const ClientAppBadge = ({ screen, compact = false, showSlide = true, showFallback = false }) => {
  if (!screen) return null;
  const info = screen.client_info || {};
  const appLabel = formatClientAppShort(screen.client_app);
  const hasTelemetry = Boolean(appLabel || screen.ws_connected || info.active_slide_title);
  const isBrasovSlug = /^smbv/i.test(screen.slug || '');

  if (!hasTelemetry) {
    if (!showFallback) return null;
    return (
      <div className={`flex items-center flex-wrap gap-1.5 min-w-0 ${compact ? '' : 'w-full'}`}>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-tight border ${
            isBrasovSlug
              ? 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
              : 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700/70'
          }`}
          title={
            isBrasovSlug
              ? 'TV-ul rulează versiunea anterioară; va raporta Media Station X / WebSocket după reîncărcare pe TV'
              : 'Player standard (telemetria v2 / MSX este activă pe playerul nou)'
          }
        >
          <Monitor className="w-3 h-3 shrink-0" />
          <span className="truncate">{isBrasovSlug ? 'Așteaptă refresh TV/MSX' : 'Player clasic'}</span>
        </span>
      </div>
    );
  }

  const isMsx = /media station x/i.test(appLabel || '') || Boolean(info.msx_mode);
  const slideIdx = Number.isInteger(info.active_slide_index) ? info.active_slide_index : null;
  const slidesTotal = Number.isInteger(info.slides_total) ? info.slides_total : null;

  return (
    <div className={`flex flex-col gap-1 min-w-0 ${compact ? '' : 'w-full'}`}>
      <div className="flex items-center flex-wrap gap-1.5 min-w-0">
        {appLabel && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-tight border ${
              isMsx
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70'
                : 'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70'
            }`}
            title={`Client TV: ${screen.client_app}${info.viewport ? ` · ${info.viewport}` : ''}`}
          >
            {isMsx ? <Tv className="w-3 h-3 shrink-0" /> : <Monitor className="w-3 h-3 shrink-0" />}
            <span className="truncate max-w-[130px]">{appLabel}</span>
          </span>
        )}
        {screen.ws_connected && (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70"
            title="Conexiune WebSocket instant activă"
          >
            <Radio className="w-2.5 h-2.5 shrink-0 animate-pulse" />
            <span>WS</span>
          </span>
        )}
        {info.paused && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
            <Pause className="w-2.5 h-2.5 shrink-0" />
            <span>Pauză</span>
          </span>
        )}
        {info.is_override && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70">
            <Sparkles className="w-2.5 h-2.5 shrink-0" />
            <span>Remote</span>
          </span>
        )}
      </div>

      {showSlide && (info.active_slide_title || info.active_playlist) && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 min-w-0">
          <Play className="w-3 h-3 text-emerald-500 shrink-0 fill-current" />
          <span className="truncate font-medium">
            {info.active_slide_title || info.active_playlist}
          </span>
          {slideIdx !== null && slidesTotal > 0 && (
            <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
              {slideIdx + 1}/{slidesTotal}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const ScreenRemoteModal = ({ screen: initialScreen, open, onOpenChange, onUpdated }) => {
  const [liveScreen, setLiveScreen] = useState(initialScreen || null);
  const [activeTab, setActiveTab] = useState('content');
  const [contents, setContents] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sendingKey, setSendingKey] = useState(null);
  const [copiedMsx, setCopiedMsx] = useState(false);

  useEffect(() => {
    setLiveScreen(initialScreen || null);
  }, [initialScreen]);

  const screenId = initialScreen?.id;
  const screenOrgId = initialScreen?.organization_id || 'default_sushimaster';

  const refreshScreen = useCallback(async () => {
    if (!screenId) return;
    try {
      const res = await api.get(`/screens/${screenId}`);
      if (res.data) {
        setLiveScreen(res.data);
      }
    } catch (e) {
      // keep existing snapshot on transient poll errors
    }
  }, [screenId]);

  useEffect(() => {
    if (!open || !screenId) return;
    refreshScreen();
    const timer = setInterval(() => {
      if (!document.hidden) refreshScreen();
    }, 3500);
    return () => clearInterval(timer);
  }, [open, screenId, refreshScreen]);

  useEffect(() => {
    if (!open || !screenId) return;
    let cancelled = false;
    setMediaLoading(true);
    setSearchQuery('');
    Promise.all([
      api.get('/content', { params: { org_id: screenOrgId } }),
      api.get('/playlists', { params: { org_id: screenOrgId } }),
    ])
      .then(([contentRes, playlistsRes]) => {
        if (cancelled) return;
        setContents(Array.isArray(contentRes.data) ? contentRes.data : []);
        setPlaylists(Array.isArray(playlistsRes.data) ? playlistsRes.data : []);
      })
      .catch(() => {
        if (!cancelled) {
          toast.error('Nu s-a putut încărca biblioteca media a organizației');
        }
      })
      .finally(() => {
        if (!cancelled) setMediaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, screenId, screenOrgId]);

  const scr = liveScreen || initialScreen;
  const info = scr?.client_info || {};
  const isOnline = scr?.status === 'online' || scr?.status === 'active';
  const slideUrl = resolveMediaUrl(info.active_slide_url);
  const msxParamUrl = scr?.slug ? `https://smr.onl/msx/${scr.slug}` : '';

  const filteredContents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contents.filter((c) => {
      if (!c.file_url) return false;
      if (!q) return true;
      return (
        (c.title || '').toLowerCase().includes(q) ||
        (c.type || '').toLowerCase().includes(q)
      );
    });
  }, [contents, searchQuery]);

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return playlists.filter((p) => {
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q);
    });
  }, [playlists, searchQuery]);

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
          : 'Comandă salvată (se aplică la următorul heartbeat TV)'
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

  const handleCopyMsx = () => {
    if (!msxParamUrl) return;
    navigator.clipboard.writeText(msxParamUrl);
    setCopiedMsx(true);
    toast.success('Parametrul Media Station X a fost copiat');
    setTimeout(() => setCopiedMsx(false), 1800);
  };

  if (!scr) return null;

  const slideIndexDisplay =
    Number.isInteger(info.active_slide_index) && info.slides_total > 0
      ? `${info.active_slide_index + 1} / ${info.slides_total}`
      : null;

  const formattedTelemetryTime = info.last_telemetry_at
    ? new Date(info.last_telemetry_at).toLocaleTimeString('ro-RO', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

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
                Control în timp real și telemetrie activă pentru ecran ({scr.slug})
              </DialogDescription>
            </div>
          </div>

          {/* Telemetry status pills */}
          <div className="flex items-center flex-wrap gap-1.5 pt-1">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                  : 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
              {isOnline ? 'ONLINE' : 'OFFLINE'}
            </span>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                scr.ws_connected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                  : 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              {scr.ws_connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {scr.ws_connected ? 'WS Instant' : 'Heartbeat 20s'}
            </span>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70">
              <Monitor className="w-3 h-3" />
              {scr.client_app || 'Așteaptă client v2'}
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
          {/* Now Playing Live Card */}
          <div className="rounded-3xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 p-4 flex flex-col sm:flex-row gap-4">
            <div className="relative w-full sm:w-48 aspect-video rounded-2xl overflow-hidden bg-slate-900 border border-slate-200/50 dark:border-slate-700 shrink-0 flex items-center justify-center">
              {slideUrl ? (
                isVideoAsset(slideUrl) ? (
                  <video
                    src={slideUrl}
                    muted
                    autoPlay
                    loop
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={slideUrl}
                    alt={info.active_slide_title || 'Slide activ'}
                    className="w-full h-full object-cover"
                  />
                )
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-slate-400">
                  <Tv className="w-7 h-7" />
                  <span className="text-[11px]">Fără preview activ</span>
                </div>
              )}
              {slideIndexDisplay && (
                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-bold tabular-nums backdrop-blur-sm">
                  {slideIndexDisplay}
                </span>
              )}
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Acum pe TV
                  </span>
                  {info.is_override && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300">
                      <Sparkles className="w-2.5 h-2.5" />
                      Override manual
                    </span>
                  )}
                  {info.paused && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300">
                      <Pause className="w-2.5 h-2.5" />
                      În pauză
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {info.active_slide_title || 'Așteaptă telemetria de la player'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Playlist: <span className="font-semibold text-slate-700 dark:text-slate-200">{info.active_playlist || '—'}</span>
                </p>
              </div>

              <div className="flex items-center flex-wrap justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                <span>
                  {formattedTelemetryTime ? `Telemetrie: ${formattedTelemetryTime}` : 'Telemetrie nedisponibilă încă'}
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

          {/* Library Picker: Play any Media or Playlist directly on TV */}
          <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="inline-flex p-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 self-start">
                <button
                  type="button"
                  onClick={() => setActiveTab('content')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all tabular-nums ${
                    activeTab === 'content'
                      ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Conținut Media ({filteredContents.length})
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
                  Playlist-uri ({filteredPlaylists.length})
                </button>
              </div>

              <div className="relative flex-1 sm:max-w-xs min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={activeTab === 'content' ? 'Caută imagine, video...' : 'Caută playlist...'}
                  className="w-full min-h-[44px] md:min-h-[38px] pl-10 pr-4 rounded-full bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                />
              </div>
            </div>

            <div className="max-h-[260px] overflow-y-auto overscroll-contain space-y-2 pr-1">
              {mediaLoading ? (
                <div className="py-10 flex items-center justify-center text-slate-400 text-xs gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Se încarcă biblioteca...</span>
                </div>
              ) : activeTab === 'content' ? (
                filteredContents.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Niciun conținut disponibil pentru această căutare.
                  </div>
                ) : (
                  filteredContents.map((item) => {
                    const itemType = (item.type || 'image').toLowerCase();
                    const rawThumb = itemType === 'web' ? item.thumbnail_url : (item.thumbnail_url || item.file_url);
                    const thumb = resolveMediaUrl(rawThumb);
                    const isBusy = sendingKey === `content:${item.id}`;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 p-2.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 hover:bg-slate-100/90 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/60 transition-colors min-w-0"
                      >
                        <div className="w-16 aspect-video rounded-xl overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center">
                          {thumb && !isVideoAsset(thumb) ? (
                            <img src={thumb} alt={item.title} className="w-full h-full object-cover" loading="lazy" />
                          ) : itemType === 'video' ? (
                            <Film className="w-4 h-4 text-slate-400" />
                          ) : itemType === 'web' ? (
                            <Globe className="w-4 h-4 text-sky-400" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {item.title}
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            <span className="uppercase font-medium">{itemType}</span>
                            {item.duration ? <span>· {item.duration}s</span> : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => sendCommand('play_content', { content_id: item.id }, `content:${item.id}`)}
                          disabled={Boolean(sendingKey)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shadow-sm transition-all shrink-0 disabled:opacity-50 touch-manipulation"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                          <span>Redă acum</span>
                        </button>
                      </div>
                    );
                  })
                )
              ) : filteredPlaylists.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Niciun playlist disponibil pentru această căutare.
                </div>
              ) : (
                filteredPlaylists.map((pl) => {
                  const isBusy = sendingKey === `playlist:${pl.id}`;
                  const itemsCount = Array.isArray(pl.items) ? pl.items.length : 0;
                  return (
                    <div
                      key={pl.id}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 hover:bg-slate-100/90 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/60 transition-colors min-w-0"
                    >
                      <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200/70 dark:border-brand-800/70 text-brand-600 dark:text-brand-400 shrink-0 flex items-center justify-center">
                        <ListVideo className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {pl.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {itemsCount} {itemsCount === 1 ? 'element' : 'elemente'}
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
