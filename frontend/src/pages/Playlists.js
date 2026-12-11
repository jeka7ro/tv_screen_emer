import React, { useState, useEffect } from 'react';
import { DashboardLayout } from '../components/DashboardLayout';
import { List as ListIcon, Plus, Edit, Trash2, ArrowUp, ArrowDown, LayoutGrid, Film, ImageIcon, Clock, Copy, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Folder, FolderOpen, Monitor, MapPin, Filter, Airplay, Eye, Play, Pause, ZoomIn, X } from 'lucide-react';
import api from '../utils/api';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from '../components/ui/dialog';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { useViewMode } from '../hooks/useViewMode';
import { ViewToggle } from '../components/ViewToggle';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths, addWeeks, subWeeks, isSameWeek, parseISO } from 'date-fns';
import { ro } from 'date-fns/locale';
import { EventsCalendar } from '../components/EventsCalendar';
import { PlaylistSimulation } from '../components/PlaylistSimulation';
import { HoverCard, HoverCardTrigger, HoverCardContent } from '../components/ui/hover-card';
import { getScreenLiveness } from '../components/ScreenRemoteModal';
import { useConfirm } from '../hooks/useConfirm';

export const resolveMediaUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  const backend = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8002';
  return `${backend.replace(/\/$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const getYouTubeEmbedUrl = (url) => {
  if (!url) return '';
  const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/);
  return match ? `https://www.youtube.com/embed/${match[1]}?autoplay=1` : url;
};

export const calculateTotalDuration = (items) => {
  if (!items || !Array.isArray(items)) return 0;
  return items.reduce((total, item) => {
    const itemDuration = parseInt(item.duration) || 10;
    return total + itemDuration;
  }, 0);
};

export const formatDuration = (seconds) => {
  if (!seconds) return '00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) {
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

const MediaLightboxModal = ({ item, onClose }) => {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!item) return null;
  const resolvedUrl = resolveMediaUrl(item.file_url);

  return (
    <div 
      className="fixed inset-0 z-[99999] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="relative max-w-5xl w-full bg-slate-950 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/80 bg-slate-900/80">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-brand-500/10 text-brand-400">
              {item.type === 'video' ? <Film className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-white line-clamp-1">{item.title}</h3>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="uppercase font-bold tracking-wider text-brand-400">{item.type}</span>
                {item.duration ? <span>• {item.duration}s durată</span> : null}
                {item.category ? <span>• {item.category}</span> : null}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
            title="Închide (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Media View */}
        <div className="relative flex-1 min-h-[350px] max-h-[calc(90vh-140px)] bg-black flex items-center justify-center p-3 overflow-hidden">
          {item.type === 'video' ? (
            <video
              src={resolvedUrl}
              controls
              autoPlay
              playsInline
              className="w-full h-full max-h-[70vh] object-contain rounded-xl"
            />
          ) : item.type === 'youtube' ? (
            <iframe
              src={getYouTubeEmbedUrl(item.file_url)}
              title={item.title}
              className="w-full aspect-video max-h-[70vh] rounded-xl border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : item.type === 'web' ? (
            <iframe
              src={item.file_url}
              title={item.title}
              className="w-full h-[65vh] rounded-xl border-0 bg-white"
            />
          ) : (
            <img
              src={resolvedUrl}
              alt={item.title}
              className="w-full h-full max-h-[70vh] object-contain rounded-xl"
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800/80 bg-slate-900/60 flex items-center justify-between text-xs text-slate-400">
          <span className="truncate max-w-[60%]">{item.file_name || item.title}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={onClose}
            className="h-8 text-xs font-semibold"
          >
            Închide Previzualizarea
          </Button>
        </div>
      </div>
    </div>
  );
};

const PlaylistSlideshowModal = ({ playlist, content, onClose, onPreviewItem, onSwitchToScreenSim }) => {
  const items = playlist?.items || [];
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setCurrentIndex(idx => (idx + 1) % Math.max(1, items.length));
        setProgress(0);
      }
      if (e.key === 'ArrowLeft') {
        setCurrentIndex(idx => (idx - 1 + items.length) % Math.max(1, items.length));
        setProgress(0);
      }
      if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying(p => !p);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items.length, onClose]);

  const currentPlayItem = items[currentIndex];
  const currentContent = content.find(c => c.id === currentPlayItem?.content_id);
  const slideDuration = parseInt(currentPlayItem?.duration) || 10;

  useEffect(() => {
    if (!isPlaying || items.length === 0) return;

    setProgress(0);
    const intervalMs = 100;
    const totalMs = Math.max(slideDuration, 1) * 1000;
    const step = (intervalMs / totalMs) * 100;

    const timer = setInterval(() => {
      setProgress(prev => {
        if (prev >= 100) {
          setCurrentIndex(idx => (idx + 1) % items.length);
          return 0;
        }
        return prev + step;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [currentIndex, isPlaying, slideDuration, items.length]);

  if (!playlist) return null;
  const currentUrl = currentContent ? resolveMediaUrl(currentContent.file_url) : '';

  return (
    <div 
      className="fixed inset-0 z-[99990] bg-black/90 backdrop-blur-md flex flex-col justify-between p-4 md:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div 
        className="flex items-center justify-between bg-slate-900/90 border border-slate-800 rounded-2xl px-6 py-3 shadow-xl backdrop-blur-md"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-brand-500/10 text-brand-400">
            <Airplay className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              {playlist.name}
              <span className="text-xs bg-brand-500/20 text-brand-300 font-bold px-2 py-0.5 rounded-full border border-brand-500/30">
                Slide {items.length > 0 ? currentIndex + 1 : 0} din {items.length}
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Durată acest slide: <strong className="text-white">{slideDuration} secunde</strong> • Total playlist: {formatDuration(calculateTotalDuration(items))}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {onSwitchToScreenSim && (
            <Button
              size="sm"
              variant="outline"
              onClick={onSwitchToScreenSim}
              className="text-xs font-semibold text-slate-300 border-slate-700 hover:bg-slate-800 gap-1.5"
            >
              <Monitor className="w-4 h-4 text-brand-400" />
              Simulare Ecrane TV
            </Button>
          )}

          {currentContent && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onPreviewItem(currentContent)}
              className="text-xs font-semibold gap-1.5"
            >
              <ZoomIn className="w-4 h-4" />
              Vizualizare Mărită Fișier
            </Button>
          )}

          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
            title="Închide (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Display Area (16:9 TV Screen Frame) */}
      <div 
        className="flex-1 flex items-center justify-center my-3 relative min-h-0"
        onClick={e => e.stopPropagation()}
      >
        <div className="relative w-full max-w-5xl aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl border-4 border-slate-800/80 flex items-center justify-center">
          {items.length === 0 ? (
            <div className="text-center text-slate-500 p-8">
              <Film className="w-16 h-16 mx-auto mb-3 opacity-20" />
              <p className="text-lg font-bold">Playlist-ul nu conține elemente</p>
            </div>
          ) : !currentContent ? (
            <div className="text-center text-rose-400 p-8">
              <p className="text-sm font-bold">Fișier media negăsit sau șters</p>
            </div>
          ) : currentContent.type === 'video' ? (
            <video
              key={currentUrl}
              src={currentUrl}
              className="w-full h-full object-contain"
              autoPlay
              muted
              playsInline
              loop
            />
          ) : currentContent.type === 'youtube' ? (
            <iframe
              key={currentUrl}
              src={getYouTubeEmbedUrl(currentContent.file_url)}
              title={currentContent.title}
              className="w-full h-full border-0"
              allow="autoplay; encrypted-media"
            />
          ) : currentContent.type === 'web' ? (
            <iframe
              key={currentUrl}
              src={currentContent.file_url}
              title={currentContent.title}
              className="w-full h-full border-0 bg-white"
            />
          ) : (
            <img
              key={currentUrl}
              src={currentUrl}
              alt={currentContent.title}
              className="w-full h-full object-contain animate-in fade-in duration-300"
            />
          )}

          {/* Countdown Progress Bar at top of screen */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-white/10 z-20">
            <div 
              className="h-full bg-gradient-to-r from-brand-500 to-amber-500 transition-all ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Floating Slide Badge */}
          {currentContent && (
            <div className="absolute bottom-4 left-4 z-20 bg-black/70 backdrop-blur-md border border-white/10 rounded-xl px-3 py-1.5 text-white flex items-center gap-2 shadow-lg">
              <span className="text-xs font-bold truncate max-w-[250px]">{currentContent.title}</span>
              <span className="text-[10px] text-brand-300 uppercase font-bold">{currentContent.type}</span>
              <span className="text-[10px] text-slate-400">• {slideDuration}s</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Controls & Filmstrip */}
      <div 
        className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3 shadow-xl backdrop-blur-md flex flex-col gap-2.5 max-w-5xl mx-auto w-full"
        onClick={e => e.stopPropagation()}
      >
        {/* Controls row */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setCurrentIndex(idx => (idx - 1 + items.length) % items.length);
                setProgress(0);
              }}
              disabled={items.length <= 1}
              className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 disabled:opacity-30 transition-colors"
              title="Slide Anterior"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="p-2 px-3 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors"
              title={isPlaying ? "Pauză" : "Pornește"}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-white" />}
              <span>{isPlaying ? 'Pauză' : 'Play'}</span>
            </button>

            <button
              onClick={() => {
                setCurrentIndex(idx => (idx + 1) % items.length);
                setProgress(0);
              }}
              disabled={items.length <= 1}
              className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 disabled:opacity-30 transition-colors"
              title="Slide Următor"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="text-xs text-slate-400">
            Slide <strong className="text-white">{items.length > 0 ? currentIndex + 1 : 0}</strong> din <strong className="text-white">{items.length}</strong>
          </div>
        </div>

        {/* Filmstrip thumbnails */}
        {items.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1 px-1 scrollbar-thin">
            {items.map((item, idx) => {
              const ci = content.find(c => c.id === item.content_id);
              const isActive = idx === currentIndex;
              const thumbUrl = ci ? resolveMediaUrl(ci.thumbnail_url || ci.file_url) : '';
              return (
                <div
                  key={idx}
                  onClick={() => {
                    setCurrentIndex(idx);
                    setProgress(0);
                  }}
                  className={`relative shrink-0 w-20 h-12 rounded-xl overflow-hidden bg-black cursor-pointer border-2 transition-all ${
                    isActive ? 'border-brand-500 ring-2 ring-brand-500/50 scale-105' : 'border-slate-800 opacity-60 hover:opacity-100 hover:border-slate-700'
                  }`}
                  title={`${ci?.title || 'Slide ' + (idx + 1)} — ${item.duration || 10}s`}
                >
                  {ci?.type === 'video' ? (
                    <video src={thumbUrl} className="w-full h-full object-cover" muted preload="metadata" />
                  ) : (
                    <img src={thumbUrl} alt="" className="w-full h-full object-cover" />
                  )}
                  <div className="absolute bottom-0 inset-x-0 bg-black/80 px-1 py-0.5 flex items-center justify-between text-[8px] font-bold text-white">
                    <span>#{idx + 1}</span>
                    <span>{item.duration || 10}s</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const MediaHoverPreview = ({ item, className, onPreview, onError }) => {
  const [hasError, setHasError] = useState(false);

  if (!item) return null;

  const resolvedUrl = resolveMediaUrl(item.file_url);
  const resolvedThumb = resolveMediaUrl(item.thumbnail_url || item.file_url);

  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onPreview) {
      onPreview(item);
    }
  };

  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <div 
          onClick={handleClick}
          className={`rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden shrink-0 bg-slate-900 flex items-center justify-center relative shadow-xs cursor-pointer group/vid ${className || 'w-10 h-10'}`}
          title="Click pentru previzualizare mărită"
        >
          {hasError ? (
            <div className="w-full h-full flex flex-col items-center justify-center bg-rose-950/80 p-0.5">
              <span className="text-[7px] font-black text-rose-300 text-center leading-tight">FIȘIER<br/>LIPSĂ</span>
            </div>
          ) : item.type === 'video' ? (
            <>
              <video 
                src={resolvedUrl} 
                className="w-full h-full object-cover"
                autoPlay 
                muted 
                loop 
                playsInline
                onError={() => { setHasError(true); if (onError) onError(item.id); }}
              />
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover/vid:opacity-100 transition-opacity">
                <Eye className="w-3.5 h-3.5 text-white drop-shadow" />
              </div>
            </>
          ) : item.type === 'youtube' ? (
            <div className="w-full h-full bg-red-900/40 flex items-center justify-center text-red-500">
              <Film className="w-4 h-4" />
            </div>
          ) : (
            <>
              <img 
                src={resolvedThumb} 
                alt="" 
                className="w-full h-full object-cover group-hover/vid:scale-105 transition-transform" 
                onError={() => { setHasError(true); if (onError) onError(item.id); }}
              />
              <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover/vid:opacity-100 transition-opacity">
                <Eye className="w-3.5 h-3.5 text-white drop-shadow" />
              </div>
            </>
          )}
        </div>
      </HoverCardTrigger>
      <HoverCardContent side="right" sideOffset={10} className="w-64 p-2 bg-slate-900 border-slate-800 shadow-2xl z-[100] rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 pointer-events-none">
        {item.type === 'video' ? (
          <div className="rounded-lg overflow-hidden bg-black aspect-video flex items-center justify-center">
            <video 
              src={resolvedUrl} 
              className="w-full h-full object-contain"
              autoPlay 
              muted 
              loop 
              playsInline
            />
          </div>
        ) : item.type === 'youtube' ? (
          <div className="p-3 text-center text-xs text-slate-300">
            <Film className="w-8 h-8 text-red-500 mx-auto mb-1" />
            <p className="font-bold truncate">{item.title}</p>
            <p className="text-[10px] text-slate-400">YouTube Video</p>
          </div>
        ) : (
          <div className="rounded-lg overflow-hidden bg-black flex items-center justify-center">
            <img src={resolvedUrl} alt="" className="w-full h-auto max-h-[250px] object-contain" />
          </div>
        )}
        <div className="mt-1 px-1 flex items-center justify-between text-[10px] text-slate-400">
          <span className="truncate max-w-[150px]">{item.title}</span>
          <span className="text-brand-400 font-bold">Click pt. preview</span>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
};

export const Playlists = () => {
    const { confirm, ConfirmDialog } = useConfirm();
  const [playlists, setPlaylists] = useState([]);
  const [happyHours, setHappyHours] = useState([]);
  const [content, setContent] = useState([]);
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date());

  const [showDialog, setShowDialog] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    autoplay: true,
    loop: true,
    brand: '',
    color: '#EF4444',
    is_scheduled: false,
    start_at: '',
    end_at: ''
  });
  const [brands, setBrands] = useState([]);
  const [screens, setScreens] = useState([]);
  const [locations, setLocations] = useState([]);
  const [playlistItems, setPlaylistItems] = useState([]);
  const [locationSearch, setLocationSearch] = useState('');
  const [viewMode, setViewMode] = useViewMode('view_mode_playlists', 'grid');

  const [editingPlaylist, setEditingPlaylist] = useState(null);
  const [generalDuration, setGeneralDuration] = useState(10);
  const [previewMediaItem, setPreviewMediaItem] = useState(null);
  const [slideshowPlaylist, setSlideshowPlaylist] = useState(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [calendarView, setCalendarView] = useState('week');
  // Fix: Add missing state for selectedPlaylists
  const [selectedPlaylists, setSelectedPlaylists] = useState([]);
  const [showSimulation, setShowSimulation] = useState(false);
  const [filterWithScreens, setFilterWithScreens] = useState(true); // Default to true
  const [selectedLocationForScreens, setSelectedLocationForScreens] = useState(null);

  // Drag & Drop state
  const [draggedPlaylistId, setDraggedPlaylistId] = useState(null);
  const [droppingOnScreenId, setDroppingOnScreenId] = useState(null);
  const [showScreensPanel, setShowScreensPanel] = useState(false);
  const [screenAssignOpen, setScreenAssignOpen] = useState(null); // playlist id with open dropdown

  // Screen zones (active content per screen)
  const [screenZones, setScreenZones] = useState({});
  const [screenLocationFilter, setScreenLocationFilter] = useState('all');
  const [contentFilter, setContentFilter] = useState('all');

  useEffect(() => {
    loadData();
    // Update current date every minute to keep the red line accurate
    const interval = setInterval(() => setCurrentDate(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  // Auto-open edit modal if "edit" parameter is present
  useEffect(() => {
    if (playlists.length === 0 || screens.length === 0) return;
    
    const params = new URLSearchParams(window.location.search);
    const editId = params.get('edit');
    
    if (editId) {
      const playlistToEdit = playlists.find(p => p.id === editId);
      if (playlistToEdit && !showDialog) {
        handleEdit(playlistToEdit);
        // Clear param so it doesn't re-open on refresh
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, [playlists, screens, screenZones]);

  const loadData = async () => {
    try {
      const [playlistsRes, contentRes, brandsRes, screensRes, locationsRes, happyHoursRes, foldersRes] = await Promise.all([
        api.get(`/playlists?t=${new Date().getTime()}`),
        api.get('/content'),
        api.get('/brands'),
        api.get('/screens'),
        api.get('/locations'),
        api.get('/happy-hours'),
        api.get('/content/folders')
      ]);
      setPlaylists(playlistsRes.data);
      setContent(contentRes.data);
      setBrands(brandsRes.data);
      setScreens(screensRes.data);
      setLocations(locationsRes.data);
      setHappyHours(happyHoursRes.data);
      setFolders(foldersRes.data);

      // Load screen zones for all screens to show active content
      const zonesMap = {};
      await Promise.all(
        screensRes.data.map(async (screen) => {
          try {
            const zonesRes = await api.get(`/screen-zones/${screen.id}`);
            zonesMap[screen.id] = zonesRes.data;
          } catch (e) {
            zonesMap[screen.id] = [];
          }
        })
      );
      setScreenZones(zonesMap);
    } catch (error) {
      toast.error('Eroare la încărcarea datelor');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const toUtcIso = (val) => {
        if (!val) return null;
        const d = new Date(val);
        return isNaN(d.getTime()) ? val : d.toISOString();
      };

      const dataToSend = {
        ...formData,
        default_duration: parseInt(generalDuration) || 10,
        brand: formData.brand ? [formData.brand] : [],
        start_at: (formData.is_scheduled && formData.start_at) ? toUtcIso(formData.start_at) : null,
        end_at: (formData.is_scheduled && formData.end_at) ? toUtcIso(formData.end_at) : null,
        items: playlistItems.map((item, index) => ({
          content_id: item.content_id,
          order: index,
          duration: parseInt(item.duration) || parseInt(generalDuration) || 10
        })),
        screen_ids: formData.is_scheduled ? formData.screen_ids : []
      };

      let playlistId;
      if (editingPlaylist) {
        await api.put(`/playlists/${editingPlaylist.id}`, dataToSend);
        playlistId = editingPlaylist.id;
        toast.success('Playlist actualizat!');
      } else {
        const response = await api.post('/playlists', dataToSend);
        playlistId = response.data.id;
        toast.success('Playlist creat!');
      }

      // Sync screen zones with formData.screen_ids
      const selectedScreenIds = formData.screen_ids || [];
      console.log('Syncing screen zones for playlist:', playlistId);
      console.log('Selected screen IDs:', selectedScreenIds);

      // For each screen, check if it should have this playlist assigned
      // NOTE: If this playlist is scheduled with a future start_at or an end_at window
      // and the screen ALREADY has a base playlist in screen_zones, we preserve the base
      // playlist in screen_zones so the backend can automatically override during [start_at, end_at]
      // and revert back to the base playlist when end_at expires!
      const isTemporarySchedule = Boolean(
        formData.is_scheduled && (
          formData.end_at ||
          (formData.start_at && new Date(formData.start_at) > new Date())
        )
      );

      for (const screen of screens) {
        const screenIdStr = String(screen.id);
        const zones = screenZones[screen.id] || [];
        const existingZone = zones.find(z => z.content_type === 'playlist' && z.playlist_id === playlistId);
        const hasOtherBasePlaylist = zones.some(z => z.content_type === 'playlist' && z.playlist_id && z.playlist_id !== playlistId);
        const shouldBeAssigned = selectedScreenIds.includes(screenIdStr);

        if (shouldBeAssigned && !existingZone) {
          if (isTemporarySchedule && hasOtherBasePlaylist) {
            // Keep existing base playlist in screen_zones; backend will override during [start_at, end_at] via playlist.screen_ids
            continue;
          }
          // Add zone
          try {
            await api.post('/screen-zones', {
              screen_id: screen.id,
              zone_id: 'zone1',
              content_type: 'playlist',
              playlist_id: playlistId
            });
          } catch (e) {
            console.error('Error adding zone:', e);
          }
        } else if (!shouldBeAssigned && existingZone) {
          // Remove zone
          try {
            await api.delete(`/screen-zones/${existingZone.id}`);
          } catch (e) {
            console.error('Error removing zone:', e);
          }
        }
      }

      console.log('Screen zones sync completed');

      // Reload screen zones to ensure UI is up to date
      const zonesMap = {};
      await Promise.all(
        screens.map(async (screen) => {
          try {
            const zonesRes = await api.get(`/screen-zones/${screen.id}`);
            zonesMap[screen.id] = zonesRes.data;
          } catch (e) {
            zonesMap[screen.id] = [];
          }
        })
      );
      setScreenZones(zonesMap);

      setShowDialog(false);
      resetForm();
      loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Eroare la salvare');
    }
  };

  const handleEdit = (playlist) => {
    setEditingPlaylist(playlist);

    // Load screen IDs from both screen zones and playlist.screen_ids (for scheduled playlists)
    const screenIdsFromZones = screens
      .filter(screen => {
        const zones = screenZones[screen.id] || [];
        return zones.some(z => z.content_type === 'playlist' && z.playlist_id === playlist.id);
      })
      .map(screen => String(screen.id));
    const savedScreenIds = Array.isArray(playlist.screen_ids)
      ? playlist.screen_ids.map(id => String(id))
      : [];
    const combinedScreenIds = Array.from(new Set([...screenIdsFromZones, ...savedScreenIds]));

    // Auto-select the first location that has selected screens
    if (combinedScreenIds.length > 0) {
      const firstSelectedScreen = screens.find(s => combinedScreenIds.includes(String(s.id)));
      if (firstSelectedScreen) {
        setSelectedLocationForScreens(firstSelectedScreen.location_id);
      }
    }

    const toLocalInput = (val) => {
      if (!val) return '';
      const d = new Date(val);
      if (isNaN(d.getTime())) return String(val).slice(0, 16);
      const offsetMs = d.getTimezoneOffset() * 60000;
      return new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
    };

    setFormData({
      name: playlist.name,
      autoplay: playlist.autoplay,
      loop: playlist.loop,
      brand: (Array.isArray(playlist.brand) ? playlist.brand[0] : playlist.brand) || '',
      color: playlist.color || '#EF4444',
      is_scheduled: playlist.is_scheduled || false,
      start_at: toLocalInput(playlist.start_at),
      end_at: toLocalInput(playlist.end_at),
      screen_ids: combinedScreenIds
    });
    const initialGeneral = playlist.default_duration || (playlist.items && playlist.items[0]?.duration) || 10;
    setGeneralDuration(initialGeneral);
    setPlaylistItems(playlist.items || []);
    setShowDialog(true);
  };

  const handleDelete = async (id) => {
    if (!(await confirm({ message: 'Sigur dorești să ștergi acest playlist?', isDanger: true }))) return;
    try {
      await api.delete(`/playlists/${id}`);
      toast.success('Playlist șters!');
      loadData();
    } catch (error) {
      toast.error('Eroare la ștergere');
    }
  };

  const handleDuplicate = async (playlist) => {
    try {
      const duplicatedData = {
        name: `${playlist.name} (Copie)`,
        autoplay: playlist.autoplay,
        loop: playlist.loop,
        brand: playlist.brand || [],
        default_duration: playlist.default_duration || 10,
        items: (playlist.items || []).map((item, index) => ({
          content_id: item.content_id,
          order: index,
          duration: item.duration || 10
        })),
        is_scheduled: false,
        screen_ids: []
      };

      await api.post('/playlists', duplicatedData);
      toast.success('Playlist duplicat cu succes!');
      loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Eroare la duplicare');
    }
  };

  const handleToggleStatus = async (playlist) => {
    try {
      const newStatus = playlist.status === 'active' ? 'inactive' : 'active';
      await api.put(`/playlists/${playlist.id}`, { ...playlist, status: newStatus });
      toast.success(`Playlist ${newStatus === 'active' ? 'activat' : 'dezactivat'}!`);
      loadData();
    } catch (error) {
      toast.error('Eroare la schimbarea statusului');
    }
  };

  const addContentToPlaylist = (contentId) => {
    const contentItem = getContentById(contentId);
    // Use video intrinsic duration if available, else generalDuration
    const defaultDuration = (contentItem?.type === 'video' && contentItem?.duration)
      ? contentItem.duration
      : (parseInt(generalDuration) || 10);

    setPlaylistItems([...playlistItems, {
      content_id: contentId,
      order: playlistItems.length,
      duration: defaultDuration
    }]);
  };

  const removeFromPlaylist = (index) => {
    setPlaylistItems(playlistItems.filter((_, i) => i !== index));
  };

  const updateItemDuration = (index, duration) => {
    const newItems = [...playlistItems];
    newItems[index] = { ...newItems[index], duration: parseInt(duration) || 0 };
    setPlaylistItems(newItems);
  };

  const moveItem = (index, direction) => {
    const newItems = [...playlistItems];
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= newItems.length) return;
    [newItems[index], newItems[newIndex]] = [newItems[newIndex], newItems[index]];
    setPlaylistItems(newItems);
  };

  const getContentById = (contentId) => {
    return content.find(c => c.id === contentId);
  };

  const resetForm = () => {
    setFormData({
      name: '',
      autoplay: true,
      loop: true,
      brand: '',
      color: '#EF4444',
      is_scheduled: false,
      start_at: '',
      end_at: '',
      screen_ids: []
    });
    setPlaylistItems([]);
    setGeneralDuration(10);
    setEditingPlaylist(null);
    setLocationSearch('');
  };

  const getBrandLogo = (brandName) => {
    const brand = brands.find(b => b.name === brandName);
    return brand?.logo_url;
  };

  const calculateTotalDuration = (items) => {
    if (!items || !Array.isArray(items)) return 0;
    return items.reduce((total, item) => {
      // Use item.duration if set, otherwise try to find content default duration
      const itemDuration = parseInt(item.duration) || 10;
      return total + itemDuration;
    }, 0);
  };

  const formatDuration = (seconds) => {
    if (!seconds) return '00:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;

    if (h > 0) {
      return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const calculateEffectiveHours = (playlist, dayDate) => {
    if (!playlist.is_scheduled || !playlist.start_at) return null;

    // Operating window: 10:00 - 22:00
    const startLimit = new Date(dayDate);
    startLimit.setHours(10, 0, 0, 0);
    const endLimit = new Date(dayDate);
    endLimit.setHours(22, 0, 0, 0);

    const pStart = new Date(playlist.start_at);
    const pEnd = playlist.end_at ? new Date(playlist.end_at) : endLimit;

    const effectiveStart = new Date(Math.max(pStart.getTime(), startLimit.getTime()));
    const effectiveEnd = new Date(Math.min(pEnd.getTime(), endLimit.getTime()));

    if (effectiveStart >= effectiveEnd) return null;

    const durationMs = effectiveEnd - effectiveStart;
    const hours = (durationMs / (1000 * 60 * 60)).toFixed(1);

    return {
      start: format(effectiveStart, 'HH:mm'),
      end: format(effectiveEnd, 'HH:mm'),
      hours: parseFloat(hours).toString() + 'h'
    };
  };

  // Drag & Drop: assign playlist to screen
  const handleDropOnScreen = async (screenId) => {
    if (!draggedPlaylistId) return;
    const playlist = playlists.find(p => p.id === draggedPlaylistId);
    const screen = screens.find(s => s.id === screenId);
    if (!playlist || !screen) {
      setDraggedPlaylistId(null);
      setDroppingOnScreenId(null);
      return;
    }

    // Brand matching logic
    const playlistBrand = Array.isArray(playlist.brand) ? playlist.brand[0] : playlist.brand;
    const location = locations.find(l => l.id === screen.location_id);
    const locationName = location ? location.name.toLowerCase() : '';
    const screenName = screen.name.toLowerCase();

    let isMismatch = false;
    let assumedScreenBrand = null;

    if (playlistBrand) {
      const pBrandKey = playlistBrand.split(' ')[0].toLowerCase();
      const matchesPlaylistBrand = locationName.includes(pBrandKey) || screenName.includes(pBrandKey);

      if (!matchesPlaylistBrand) {
        // Check if screen matches another brand
        for (const b of brands) {
          const otherBrandKey = b.name.split(' ')[0].toLowerCase();
          if (otherBrandKey !== pBrandKey && (locationName.includes(otherBrandKey) || screenName.includes(otherBrandKey))) {
            isMismatch = true;
            assumedScreenBrand = b.name;
            break;
          }
        }
      }
    }

    const message = isMismatch
      ? `ATENȚIE! POSIBILĂ GREȘEALĂ DE BRAND!\n\nPlaylist-ul "${playlist.name}" este pentru brandul "${playlistBrand}", dar ecranul "${screen.name}" pare să fie pentru "${assumedScreenBrand}".\n\nSigur dorești să-l atribui?`
      : `Sigur dorești să atribui playlist-ul "${playlist.name}" pe ecranul "${screen.name}"?`;

    const confirmed = await confirm({
      title: isMismatch ? 'Avertizare Brand Mismatch' : 'Confirmare Atribuire',
      message: message,
      isDanger: isMismatch,
      confirmText: 'Atribuie Playlist'
    });

    if (!confirmed) {
      setDraggedPlaylistId(null);
      setDroppingOnScreenId(null);
      return;
    }

    try {
      // Assign to the first zone (zone1) with content_type 'playlist'
      await api.post('/screen-zones', {
        screen_id: screenId,
        zone_id: 'zone1',
        content_type: 'playlist',
        playlist_id: draggedPlaylistId
      });
      toast.success(`"${playlist.name}" atribuit lui "${screen.name}"`);
      // Refresh zones for this screen to update active content display
      try {
        const zonesRes = await api.get(`/screen-zones/${screenId}`);
        setScreenZones(prev => ({ ...prev, [screenId]: zonesRes.data }));
      } catch (e) { }
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Eroare la atribuire');
    } finally {
      setDraggedPlaylistId(null);
      setDroppingOnScreenId(null);
    }
  };

  // Toggle screen assignment for a playlist (from card button)
  const handleToggleScreenAssign = async (playlistId, screenId) => {
    const zones = screenZones[screenId] || [];
    const existingZone = zones.find(z => z.content_type === 'playlist' && z.playlist_id === playlistId);

    try {
      if (existingZone) {
        // Unassign
        await api.delete(`/screen-zones/${existingZone.id}`);
        toast.success('Playlist dezatribuit de pe ecran');
      } else {
        // Assign
        await api.post('/screen-zones', {
          screen_id: screenId,
          zone_id: 'zone1',
          content_type: 'playlist',
          playlist_id: playlistId
        });
        const screen = screens.find(s => s.id === screenId);
        toast.success(`Playlist atribuit lui "${screen?.name}"`);
      }
      // Refresh zones for this screen
      const zonesRes = await api.get(`/screen-zones/${screenId}`);
      setScreenZones(prev => ({ ...prev, [screenId]: zonesRes.data }));
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Eroare la atribuire');
    }
  };

  // Check if a playlist is assigned to a screen (either in screen_zones or scheduled via playlist.screen_ids)
  const isPlaylistOnScreen = (playlistId, screenId) => {
    const zones = screenZones[screenId] || [];
    if (zones.some(z => z.content_type === 'playlist' && z.playlist_id === playlistId)) {
      return true;
    }
    const pl = playlists.find(p => p.id === playlistId);
    if (pl && pl.is_scheduled && Array.isArray(pl.screen_ids) && pl.screen_ids.map(String).includes(String(screenId))) {
      return true;
    }
    return false;
  };

  // Brands logic
  const [selectedBrands, setSelectedBrands] = useState([]);

  const filteredPlaylists = selectedBrands.length === 0
    ? playlists
    : playlists.filter(p => {
      const brand = Array.isArray(p.brand) ? p.brand[0] : p.brand;
      return selectedBrands.includes(brand);
    });

  const toggleBrandFilter = (brandName) => {
    if (selectedBrands.includes(brandName)) {
      setSelectedBrands(selectedBrands.filter(b => b !== brandName));
    } else {
      setSelectedBrands([...selectedBrands, brandName]);
    }
  };

  const toggleSelectAll = () => {
    if (selectedPlaylists.length === filteredPlaylists.length) {
      setSelectedPlaylists([]);
    } else {
      setSelectedPlaylists(filteredPlaylists.map(p => p.id));
    }
  };

  const toggleSelectPlaylist = (id) => {
    if (selectedPlaylists.includes(id)) {
      setSelectedPlaylists(selectedPlaylists.filter(pid => pid !== id));
    } else {
      setSelectedPlaylists([...selectedPlaylists, id]);
    }
  };

  const sortedPlaylists = [...filteredPlaylists].sort((a, b) => {
    // If one is scheduled and other is not, scheduled comes first
    if (a.is_scheduled && !b.is_scheduled) return -1;
    if (!a.is_scheduled && b.is_scheduled) return 1;

    // If both scheduled, sort by start_at
    if (a.is_scheduled && b.is_scheduled) {
      if (!a.start_at) return 1;
      if (!b.start_at) return -1;
      return new Date(a.start_at) - new Date(b.start_at);
    }

    // Default: sort by created_at (desc)
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });

  // Group sorted playlists by location (via assigned screens)
  const getPlaylistLocationIds = (playlistId) => {
    const assignedScreens = screens.filter(s => isPlaylistOnScreen(playlistId, s.id));
    const locIds = [...new Set(assignedScreens.map(s => s.location_id).filter(Boolean))];
    return locIds.length > 0 ? locIds : [null]; // null = no location
  };

  const getLocationName = (locationId) => {
    if (!locationId) return 'Fără locație';
    return locations.find(l => l.id === locationId)?.name || 'Locație necunoscută';
  };

  const playlistsByLocation = {};
  sortedPlaylists.forEach(playlist => {
    const locIds = getPlaylistLocationIds(playlist.id);
    locIds.forEach(locId => {
      const key = locId || '__none__';
      if (!playlistsByLocation[key]) playlistsByLocation[key] = [];
      playlistsByLocation[key].push(playlist);
    });
  });

  const sortedPlaylistLocationGroups = Object.entries(playlistsByLocation).sort((a, b) => {
    if (a[0] === '__none__') return 1;
    if (b[0] === '__none__') return -1;
    return getLocationName(a[0]).localeCompare(getLocationName(b[0]));
  });

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-96">
          <div className="spinner"></div>
        </div>
          <ConfirmDialog />
        </DashboardLayout>
    );
  }

  return (
    <>
      <DashboardLayout>
        <div className="animate-in" data-testid="playlists-page">
          <div className="flex flex-col gap-6 mb-8">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-4xl font-bold text-slate-800 dark:text-slate-200 mb-2">Playlist-uri</h1>
                <p className="text-slate-500 dark:text-slate-400">Creează și gestionează secvențe de conținut</p>
              </div>
              <div className="flex gap-3">


                <Dialog open={showDialog} onOpenChange={(open) => {
                  setShowDialog(open);
                  if (!open) resetForm();
                }}>
                  <DialogTrigger asChild>
                    <Button className="btn-primary px-6 py-2 rounded-full text-sm font-semibold shadow-md hover:shadow-lg transition-all h-[44px]" data-testid="add-playlist-button">
                      <Plus className="w-5 h-5 mr-2" />
                      Creează playlist
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="glass-panel max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
                    <DialogHeader>
                      <DialogTitle>
                        {editingPlaylist ? 'Editează playlist-ul' : 'Creează playlist nou'}
                      </DialogTitle>
                      <DialogDescription className="hidden">
                        Detalii despre playlist-ul tău.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto pr-1" style={{ maxHeight: 'calc(90vh - 120px)' }}>
                      <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-4 py-4">
                          <div className="flex items-start gap-3">
                            <div className="flex-1 space-y-1.5">
                              <Label htmlFor="name" className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Nume playlist</Label>
                              <Input
                                id="name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                className="font-medium bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 focus:bg-white dark:bg-slate-900 transition-colors"
                                placeholder="Ex: Campanie Primăvară 2024"
                              />
                            </div>

                            <div className="space-y-1.5 w-[160px]">
                              <Label htmlFor="brand" className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Brand</Label>
                              <Select
                                value={formData.brand}
                                onValueChange={(value) => setFormData({ ...formData, brand: value })}
                              >
                                <SelectTrigger className="bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700">
                                  <SelectValue placeholder="Brand" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="unknown">Fără brand</SelectItem>
                                  {brands.map(brand => (
                                    <SelectItem key={brand.id} value={brand.name || "unknown"}>
                                      <div className="flex items-center gap-2">
                                        {brand.logo_url && (
                                          <img src={brand.logo_url} alt="" className="w-4 h-4 object-cover rounded-full" />
                                        )}
                                        <span>{brand.name}</span>
                                      </div>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-1.5 flex-1 max-w-[60px]">
                              <Label htmlFor="color" className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Culoare</Label>
                              <div className="relative w-10 h-10 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden shrink-0 cursor-pointer hover:scale-105 transition-transform" style={{ backgroundColor: formData.color }}>
                                <input
                                  type="color"
                                  id="color"
                                  value={formData.color}
                                  onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                  title="Alege culoare"
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-6 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={formData.autoplay}
                              onChange={(e) => setFormData({ ...formData, autoplay: e.target.checked })}
                              className="rounded"
                            />
                            <span className="text-sm text-slate-700 dark:text-slate-300">Autoplay</span>
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={formData.loop}
                              onChange={(e) => setFormData({ ...formData, loop: e.target.checked })}
                              className="rounded"
                            />
                            <span className="text-sm text-slate-700 dark:text-slate-300">Repetă playlist</span>
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={formData.is_scheduled}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                // Calculate local ISO string for defaults
                                const now = new Date();
                                const toLocalISO = (date) => {
                                  const offsetMs = date.getTimezoneOffset() * 60000;
                                  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
                                };

                                const defaultStart = toLocalISO(now);
                                // Default end NO LONGER set automatically to allow infinite play

                                setFormData({
                                  ...formData,
                                  is_scheduled: checked,
                                  start_at: checked && !formData.start_at ? defaultStart : formData.start_at,
                                  end_at: checked ? formData.end_at : '' // Keep existing or reset if unchecked
                                });
                              }}
                              className="rounded text-brand-600 focus:ring-brand-500"
                            />
                            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Programează</span>
                          </label>
                        </div>

                        {formData.is_scheduled && (
                          <div className="grid grid-cols-2 gap-4 p-4 bg-brand-50/50 rounded-2xl border border-brand-100 animate-in fade-in slide-in-from-top-2 duration-300">
                            <div className="space-y-2">
                              <Label htmlFor="start_at" className="text-xs font-bold text-brand-700 uppercase tracking-wider">Începe la</Label>
                              <Input
                                id="start_at"
                                type="datetime-local"
                                value={formData.start_at ? formData.start_at.substring(0, 16) : ''}
                                onChange={(e) => setFormData({ ...formData, start_at: e.target.value })}
                                className="bg-white dark:bg-slate-900 border-brand-200 focus:border-brand-500 rounded-2xl shadow-sm h-10"
                                required={formData.is_scheduled}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="end_at" className="text-xs font-bold text-brand-700 uppercase tracking-wider">Se termină la (Opțional)</Label>
                              <Input
                                id="end_at"
                                type="datetime-local"
                                value={formData.end_at ? formData.end_at.substring(0, 16) : ''}
                                onChange={(e) => setFormData({ ...formData, end_at: e.target.value })}
                                className="bg-white dark:bg-slate-900 border-brand-200 focus:border-brand-500 rounded-2xl shadow-sm h-10"
                              />
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">Lasă gol pentru a rula până la oprire manuală</p>
                            </div>
                          </div>
                        )}

                        {/* Screen selection - always visible */}
                        <div className="space-y-2 mt-2 p-4 bg-slate-50/50 rounded-2xl border border-slate-200 dark:border-slate-700">
                          <div className="flex items-center justify-between mb-2">
                            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                              Selectează Ecrane {formData.screen_ids?.length > 0 && <span className="ml-1 text-brand-500 font-normal">({formData.screen_ids.length} selectate)</span>}
                            </Label>
                            <div className="flex items-center gap-2">
                              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-medium text-slate-600 dark:text-slate-400 hover:text-brand-600">
                                <input
                                  type="checkbox"
                                  checked={filterWithScreens}
                                  onChange={(e) => setFilterWithScreens(e.target.checked)}
                                  className="rounded w-3 h-3 text-brand-600 focus:ring-1 focus:ring-brand-500 border-slate-300 dark:border-slate-600"
                                />
                                Doar locații cu ecrane
                              </label>
                            </div>
                          </div>

                          {/* Split layout: Locations (left) + Screens (right) */}
                          <div className="grid grid-cols-2 gap-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden" style={{ minHeight: '180px' }}>
                            {/* Left: Locations */}
                            <div className="border-r border-slate-100 dark:border-slate-800">
                              <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                                <input
                                  type="text"
                                  placeholder="Caută locație..."
                                  value={locationSearch}
                                  onChange={(e) => setLocationSearch(e.target.value)}
                                  className="w-full text-base md:text-xs px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-full focus:ring-1 focus:ring-brand-500 outline-none bg-white dark:bg-slate-900"
                                />
                              </div>
                              <div className="max-h-40 overflow-y-auto">
                                {/* Select All */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (screens.length > 0 && formData.screen_ids?.length === screens.length) {
                                      setFormData(prev => ({ ...prev, screen_ids: [] }));
                                    } else {
                                      setFormData(prev => ({ ...prev, screen_ids: screens.map(s => s.id) }));
                                    }
                                  }}
                                  className="w-full flex items-center gap-2 text-xs px-3 py-2 font-bold text-brand-700 border-b border-brand-100 hover:bg-brand-50 transition-colors text-left"
                                >
                                  <input
                                    type="checkbox"
                                    checked={screens.length > 0 && formData.screen_ids?.length === screens.length}
                                    readOnly
                                    className="rounded text-brand-600 focus:ring-brand-500 w-3 h-3 pointer-events-none"
                                  />
                                  <span>Selectează Tot</span>
                                </button>

                                {locations
                                  .filter(loc => loc.name.toLowerCase().includes(locationSearch.toLowerCase()))
                                  .map(loc => {
                                    const locScreens = screens.filter(s => s.location_id === loc.id);
                                    if (filterWithScreens && locScreens.length === 0) return null;

                                    const allSelected = locScreens.length > 0 && locScreens.every(s => formData.screen_ids?.includes(s.id));
                                    const someSelected = locScreens.some(s => formData.screen_ids?.includes(s.id));
                                    const isActive = selectedLocationForScreens === loc.id;

                                    return (
                                      <button
                                        key={loc.id}
                                        type="button"
                                        onClick={() => setSelectedLocationForScreens(isActive ? null : loc.id)}
                                        className={`w-full flex items-center gap-2 text-xs px-3 py-2 transition-colors text-left border-b border-slate-50 last:border-0 ${isActive ? 'bg-brand-50 border-l-2 border-l-red-500' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 dark:bg-slate-800/50'
                                          }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={allSelected}
                                          ref={input => { if (input) input.indeterminate = someSelected && !allSelected; }}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            const checked = !allSelected;
                                            const screenIds = locScreens.map(s => s.id);
                                            setFormData(prev => {
                                              const current = new Set(prev.screen_ids || []);
                                              if (checked) {
                                                screenIds.forEach(id => current.add(id));
                                              } else {
                                                screenIds.forEach(id => current.delete(id));
                                              }
                                              return { ...prev, screen_ids: Array.from(current) };
                                            });
                                          }}
                                          readOnly
                                          className="rounded text-brand-600 focus:ring-brand-500 w-3 h-3 cursor-pointer"
                                        />
                                        <span className="font-medium text-slate-700 dark:text-slate-300 flex-1 truncate">{loc.name}</span>
                                        <span className="text-[10px] text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-full shrink-0">{locScreens.length}</span>
                                      </button>
                                    );
                                  })
                                }
                              </div>
                            </div>

                            {/* Right: Screens for selected location */}
                            <div className="bg-slate-50/50 dark:bg-slate-900/50">
                              <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                  {selectedLocationForScreens
                                    ? `Ecrane — ${locations.find(l => l.id === selectedLocationForScreens)?.name || ''}`
                                    : 'Selectează o locație ←'
                                  }
                                </span>
                              </div>
                              <div className="max-h-40 overflow-y-auto p-2">
                                {!selectedLocationForScreens ? (
                                  <div className="flex items-center justify-center h-28 text-xs text-slate-400">
                                    <span>Click pe o locație din stânga</span>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {screens
                                      .filter(s => s.location_id === selectedLocationForScreens)
                                      .map(screen => {
                                        const screenIdStr = String(screen.id);
                                        const isChecked = formData.screen_ids?.includes(screenIdStr) || false;

                                        return (
                                          <label
                                            key={screen.id}
                                            className={`flex items-center gap-2 px-3 py-2 rounded-2xl text-xs cursor-pointer transition-all border ${isChecked
                                              ? 'bg-brand-100 border-brand-300 text-brand-700 font-bold shadow-sm'
                                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-brand-50 hover:border-brand-200'
                                              }`}
                                          >
                                            <input
                                              type="checkbox"
                                              checked={isChecked}
                                              onChange={(e) => {
                                                const checked = e.target.checked;
                                                setFormData(prev => {
                                                  const currentIds = prev.screen_ids || [];
                                                  if (checked) {
                                                    return { ...prev, screen_ids: [...currentIds, screenIdStr] };
                                                  } else {
                                                    return { ...prev, screen_ids: currentIds.filter(id => id !== screenIdStr) };
                                                  }
                                                });
                                              }}
                                              className="rounded text-brand-600 focus:ring-brand-500 w-3.5 h-3.5"
                                            />
                                            <span className={`w-2 h-2 rounded-full shrink-0 ${isChecked ? 'bg-brand-500' : 'bg-slate-300'}`} />
                                            {screen.name}
                                          </label>
                                        );
                                      })}
                                    {screens.filter(s => s.location_id === selectedLocationForScreens).length === 0 && (
                                      <div className="text-center py-4 text-xs text-slate-400 italic">
                                        Niciun ecran la această locație
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {screens.length === 0 && (
                            <div className="text-center py-4 text-xs text-slate-400 italic">
                              Nu există ecrane disponibile. Adaugă ecrane din meniul Ecrane.
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <Label className="text-base font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                                <Plus className="w-4 h-4 text-emerald-500" />
                                Conținut
                              </Label>
                              <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-1">
                                <button
                                  type="button"
                                  onClick={(e) => { e.preventDefault(); setContentFilter('all'); }}
                                  className={`px-3 py-1 text-[10px] uppercase font-bold tracking-wider rounded-md transition-all ${contentFilter === 'all' ? 'bg-white dark:bg-slate-700 shadow-sm text-slate-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                                >
                                  Toate
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.preventDefault(); setContentFilter('video'); }}
                                  className={`px-3 py-1 text-[10px] uppercase font-bold tracking-wider rounded-md transition-all ${contentFilter === 'video' ? 'bg-white dark:bg-slate-700 shadow-sm text-slate-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                                >
                                  Video
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.preventDefault(); setContentFilter('image'); }}
                                  className={`px-3 py-1 text-[10px] uppercase font-bold tracking-wider rounded-md transition-all ${contentFilter === 'image' ? 'bg-white dark:bg-slate-700 shadow-sm text-slate-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                                >
                                  Poze
                                </button>
                              </div>
                            </div>
                            <div className="max-h-[500px] overflow-y-auto space-y-2 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 bg-slate-50 dark:bg-slate-800/50 shadow-inner">
                              {/* Named folder sections first */}
                              {folders.map(folder => {
                                const folderItems = content.filter(item => 
                                  String(item.folder_id) === String(folder.id) &&
                                  (contentFilter === 'all' || item.type === contentFilter)
                                );
                                if (folderItems.length === 0) return null;

                                const isIconUrl = folder.icon && (folder.icon.startsWith('http') || folder.icon.startsWith('/') || folder.icon.startsWith('data:'));

                                return (
                                  <details key={folder.id} className="group/folder">
                                    <summary className="flex items-center gap-2 p-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-full cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 dark:bg-slate-800/50 transition-all mb-2">
                                      {isIconUrl ? (
                                        <div className="w-4 h-4 rounded overflow-hidden shrink-0 border border-slate-200/60 dark:border-slate-700/60 bg-white dark:bg-slate-900">
                                          <img src={folder.icon} alt={folder.name} className="w-full h-full object-cover" />
                                        </div>
                                      ) : (
                                        <Folder className="w-4 h-4 shrink-0" style={{ color: folder.color }} fill={folder.color} />
                                      )}
                                      <span className="text-sm font-bold text-slate-700 dark:text-slate-300 flex-1">{folder.name}</span>
                                      <span className="text-xs text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">{folderItems.length}</span>
                                    </summary>
                                    <div className="ml-6 mt-2 space-y-2">
                                      {folderItems.map(item => (
                                        <div
                                          key={item.id}
                                          className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl hover:border-brand-200 hover:shadow-sm transition-all group"
                                        >
                                          <div className="flex items-center gap-3 flex-1 min-w-0">
                                            <MediaHoverPreview item={item} className="w-10 h-10" onPreview={setPreviewMediaItem} />
                                            <div className="cursor-pointer" onClick={() => setPreviewMediaItem(item)}>
                                              <p className="text-sm font-bold text-slate-800 dark:text-slate-200 line-clamp-1 hover:text-brand-600 transition-colors">{item.title}</p>
                                              <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest">
                                                {item.type} {item.type === 'video' && item.duration ? `• ${item.duration}s` : ''}
                                              </p>
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => setPreviewMediaItem(item)}
                                              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-brand-600 transition-colors"
                                              title="Previzualizează fișierul (foto/video)"
                                            >
                                              <Eye className="w-3.5 h-3.5" />
                                            </button>
                                            <Button
                                              type="button"
                                              onClick={() => addContentToPlaylist(item.id)}
                                              className="bg-brand-50 hover:bg-brand-600 text-brand-600 hover:text-white transition-all text-xs font-bold px-3 py-1.5 h-7 rounded-full border-none shadow-none"
                                            >
                                              Adaugă
                                            </Button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </details>
                                );
                              })}

                              {/* Root/unorganized items - collapsed by default */}
                              {(() => {
                                const rootItems = content.filter(item => 
                                  !item.folder_id &&
                                  (contentFilter === 'all' || item.type === contentFilter)
                                );
                                if (rootItems.length === 0) return null;
                                return (
                                  <details className="group/folder">
                                    <summary className="flex items-center gap-2 p-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-full cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 dark:bg-slate-800/50 transition-all mb-2">
                                      <FolderOpen className="w-4 h-4 text-slate-400 group-open/folder:text-indigo-600" />
                                      <span className="text-sm font-bold text-slate-700 dark:text-slate-300 flex-1">Fără folder</span>
                                      <span className="text-xs text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">{rootItems.length}</span>
                                    </summary>
                                    <div className="ml-6 mt-2 space-y-2">
                                      {rootItems.map(item => (
                                        <div
                                          key={item.id}
                                          className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl hover:border-brand-200 hover:shadow-sm transition-all group"
                                        >
                                          <div className="flex items-center gap-3 flex-1 min-w-0">
                                            <MediaHoverPreview item={item} className="w-10 h-10" onPreview={setPreviewMediaItem} />
                                            <div className="cursor-pointer" onClick={() => setPreviewMediaItem(item)}>
                                              <p className="text-sm font-bold text-slate-800 dark:text-slate-200 line-clamp-1 hover:text-brand-600 transition-colors">{item.title}</p>
                                              <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest">
                                                {item.type} {item.type === 'video' && item.duration ? `• ${item.duration}s` : ''}
                                              </p>
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => setPreviewMediaItem(item)}
                                              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-brand-600 transition-colors"
                                              title="Previzualizează fișierul (foto/video)"
                                            >
                                              <Eye className="w-3.5 h-3.5" />
                                            </button>
                                            <Button
                                              type="button"
                                              onClick={() => addContentToPlaylist(item.id)}
                                              className="bg-brand-50 hover:bg-brand-600 text-brand-600 hover:text-white transition-all text-xs font-bold px-3 py-1.5 h-7 rounded-full border-none shadow-none"
                                            >
                                              Adaugă
                                            </Button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </details>
                                );
                              })()}
                            </div>
                          </div>

                          <div className="space-y-3">
                            <Label className="text-base font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                              <ListIcon className="w-4 h-4 text-brand-500" />
                              Playlist ({playlistItems.length} elemente • {formatDuration(calculateTotalDuration(playlistItems))})
                            </Label>

                            {/* ── TIMELINE VIZUAL ── */}
                            {playlistItems.length > 0 && (() => {
                              const totalDur = playlistItems.reduce((s, i) => s + (parseInt(i.duration) || 10), 0);
                              const COLORS = ['#7c3aed','#2563eb','#0891b2','#059669','#d97706','#dc2626','#db2777','#65a30d'];
                              return (
                                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm">
                                  {/* Bar */}
                                  <div className="flex h-8">
                                    {playlistItems.map((item, idx) => {
                                      const pct = ((parseInt(item.duration) || 10) / totalDur) * 100;
                                      const ci = getContentById(item.content_id);
                                      return (
                                        <div
                                          key={idx}
                                          style={{ width: `${pct}%`, backgroundColor: COLORS[idx % COLORS.length] }}
                                          className="relative group flex items-center justify-center overflow-hidden transition-all hover:brightness-110 cursor-default border-r border-white/20 last:border-r-0"
                                          title={`${ci?.title || '#'+(idx+1)} — ${item.duration || 10}s`}
                                        >
                                          {pct > 6 && (
                                            <span className="text-[9px] font-bold text-white/90 truncate px-1 select-none">
                                              {item.duration || 10}s
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                  {/* Labels */}
                                  <div className="flex bg-slate-50 dark:bg-slate-800/60 px-2 py-1 gap-2 flex-wrap">
                                    {playlistItems.map((item, idx) => {
                                      const ci = getContentById(item.content_id);
                                      return (
                                        <div key={idx} className="flex items-center gap-1">
                                          <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                                          <span className="text-[9px] text-slate-500 dark:text-slate-400 truncate max-w-[80px]">{ci?.title || `#${idx+1}`}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}

                            {/* ── SETARE GENERALĂ DE TIMP & APLICARE GLOBALĂ ── */}
                            <div className="bg-gradient-to-r from-slate-50 to-brand-50/40 dark:from-slate-800/80 dark:to-brand-950/30 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-brand-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                                  <Clock className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Setare Timp General</span>
                                    <span className="text-[10px] bg-brand-100 dark:bg-brand-900/60 text-brand-700 dark:text-brand-300 font-bold px-2 py-0.5 rounded-full border border-brand-200/60 dark:border-brand-800/60">
                                      Global
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Timpul aplicat automat pe slide-urile adăugate sau peste toate existente
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 ml-auto">
                                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1 shadow-xs">
                                  <input
                                    type="number"
                                    min="1"
                                    max="3600"
                                    value={generalDuration}
                                    onChange={(e) => {
                                      const val = Math.max(1, parseInt(e.target.value) || 1);
                                      setGeneralDuration(val);
                                    }}
                                    className="w-12 text-xs font-bold text-slate-800 dark:text-slate-100 bg-transparent text-center focus:outline-none"
                                  />
                                  <span className="text-[11px] font-bold text-slate-400">sec</span>
                                </div>

                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => {
                                    const val = Math.max(1, parseInt(generalDuration) || 10);
                                    if (playlistItems.length === 0) {
                                      toast.info(`Durata generală setată la ${val}s. Slide-urile adăugate vor avea ${val}s.`);
                                      return;
                                    }
                                    setPlaylistItems(playlistItems.map(item => ({ ...item, duration: val })));
                                    toast.success(`Toate cele ${playlistItems.length} slide-uri au fost setate la ${val} secunde!`);
                                  }}
                                  className="bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold px-3 py-1.5 h-8 rounded-xl shadow-xs gap-1.5 transition-all"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  Aplică la toate ({generalDuration}s)
                                </Button>
                              </div>
                            </div>

                            <div className="max-h-[500px] overflow-y-auto space-y-3 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 bg-slate-50 dark:bg-slate-800/50 shadow-inner">
                              {playlistItems.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                                  <Plus className="w-12 h-12 mb-4 opacity-10" />
                                  <p className="font-medium">Adaugă elemente din stânga</p>
                                </div>
                              ) : (
                                playlistItems.map((item, index) => {
                                  const contentItem = getContentById(item.content_id);
                                  return (
                                    <div
                                      key={index}
                                      className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-2 shadow-sm hover:shadow-md transition-all relative group flex items-center gap-3"
                                    >
                                      {/* Order controls */}
                                      <div className="flex flex-col gap-0.5">
                                        <button
                                          type="button"
                                          onClick={() => moveItem(index, 'up')}
                                          disabled={index === 0}
                                          className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 dark:bg-slate-800 rounded disabled:opacity-30 transition-colors"
                                        >
                                          <ArrowUp className="w-3 h-3 text-slate-400" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => moveItem(index, 'down')}
                                          disabled={index === playlistItems.length - 1}
                                          className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 dark:bg-slate-800 rounded disabled:opacity-30 transition-colors"
                                        >
                                          <ArrowDown className="w-3 h-3 text-slate-400" />
                                        </button>
                                      </div>

                                      {/* Thumbnail with preview */}
                                      <MediaHoverPreview 
                                        item={contentItem} 
                                        className="w-12 h-8" 
                                        onPreview={setPreviewMediaItem}
                                        onError={(brokenContentId) => {
                                          setPlaylistItems(prev => {
                                            const filtered = prev.filter(i => i.content_id !== brokenContentId);
                                            if (filtered.length !== prev.length) {
                                              toast.error(`Fișier lipsă scos din playlist!`, {
                                                description: `Fișierul "${contentItem?.title || 'Unknown'}" nu mai există pe server și a fost eliminat automat. Salvează pentru a confirma.`
                                              });
                                            }
                                            return filtered;
                                          });
                                        }}
                                      />

                                      {/* Info */}
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                          <span className="text-[10px] font-black text-brand-500">#{index + 1}</span>
                                          <p 
                                            onClick={() => contentItem && setPreviewMediaItem(contentItem)}
                                            className="text-xs font-bold text-slate-700 dark:text-slate-300 truncate cursor-pointer hover:text-brand-600 transition-colors"
                                            title="Click pentru previzualizare fișier"
                                          >
                                            {contentItem?.title || 'Unknown'}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-1 mt-0.5">
                                          <Clock className="w-2.5 h-2.5 text-slate-400" />
                                          <input
                                            type="number"
                                            min="1"
                                            value={item.duration || 10}
                                            onChange={(e) => updateItemDuration(index, e.target.value)}
                                            className="h-5 w-12 px-1 text-[10px] font-bold text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded focus:ring-1 focus:ring-brand-500"
                                          />
                                          <span className="text-[9px] text-slate-400 uppercase">sec</span>
                                        </div>
                                      </div>

                                      {/* Actions: Preview & Delete */}
                                      <div className="flex items-center gap-0.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (contentItem) setPreviewMediaItem(contentItem);
                                          }}
                                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-brand-600 rounded-lg transition-colors"
                                          title="Previzualizează fișier (foto/video)"
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => removeFromPlaylist(index)}
                                          className="p-1.5 hover:bg-rose-50 text-slate-300 hover:text-rose-500 rounded-lg transition-colors"
                                          title="Șterge"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-3 pt-4">
                          <Button type="submit" className="btn-primary flex-1 h-11 rounded-full shadow-md hover:shadow-lg transition-all" data-testid="save-playlist-button">
                            {editingPlaylist ? 'Actualizează' : 'Creează'}
                          </Button>
                          <Button
                            type="button"
                            onClick={() => setShowDialog(false)}
                            className="btn-secondary h-11 rounded-full"
                          >
                            Anulează
                          </Button>
                        </div>
                      </form>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
            </div>



            {/* Filters Row */}
            <div className="flex flex-wrap items-center gap-4 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
              <div className="flex items-center gap-3 overflow-x-auto py-2 max-w-4xl scrollbar-hide">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-2 shrink-0">Filtrează:</span>
                <div className="flex gap-2">
                  {brands.map(brand => {
                    const count = playlists.filter(p =>
                      p.items && p.items.some(i => i.brand === brand.name || (Array.isArray(i.brand) && i.brand.includes(brand.name)))
                    ).length;

                    return (
                      <button
                        key={brand.id}
                        onClick={() => toggleBrandFilter(brand.name)}
                        className={`relative group transition-all duration-200 ${selectedBrands.includes(brand.name) ? 'scale-110 opacity-100' : 'opacity-60 hover:opacity-100 hover:scale-105'}`}
                        title={`${brand.name} (${count})`}
                      >
                        <div className={`w-8 h-8 flex items-center justify-center overflow-hidden transition-all rounded-full bg-white dark:bg-slate-900 shadow-md border border-slate-200 dark:border-slate-700 ${selectedBrands.includes(brand.name) ? 'ring-2 ring-brand-500 border-brand-500' : ''}`}>
                          {brand.logo_url ? (
                            <img src={brand.logo_url} alt={brand.name} className="w-full h-full object-cover rounded-full" />
                          ) : (
                            <span className="text-[8px] font-bold text-slate-400">{brand.name?.substring(0, 2).toUpperCase()}</span>
                          )}
                        </div>
                        {selectedBrands.includes(brand.name) && (
                          <div className="absolute -top-1.5 -right-1.5 min-w-[14px] h-[14px] px-0.5 bg-brand-600 rounded-full flex items-center justify-center text-[8px] font-bold text-white border border-white shadow-sm z-20 animate-in zoom-in duration-200">
                            {count}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                {selectedBrands.length > 0 && (
                  <button
                    onClick={() => setSelectedBrands([])}
                    className="ml-2 px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-full transition-colors uppercase tracking-wider"
                  >
                    Resetează
                  </button>
                )}
              </div>

              <div className="flex-1"></div>

              <button
                type="button"
                data-testid="screens-panel-toggle"
                aria-expanded={showScreensPanel}
                aria-label={showScreensPanel ? "Ascunde panoul Ecrane" : "Arată panoul Ecrane"}
                onClick={() => setShowScreensPanel((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full border text-xs font-semibold transition-all shrink-0 ${
                  showScreensPanel
                    ? 'bg-brand-50 dark:bg-brand-950/50 border-brand-200 dark:border-brand-800 text-brand-700 dark:text-brand-300 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Monitor className={`w-3.5 h-3.5 shrink-0 ${showScreensPanel ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400'}`} />
                <span>Ecrane</span>
                <span className="px-1.5 py-0.5 rounded-full bg-white/90 dark:bg-slate-900/90 text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700">
                  {screens.length}
                </span>
                {showScreensPanel ? (
                  <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>

              <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl flex border border-slate-200 dark:border-slate-700 shrink-0">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-2xl transition-all ${viewMode === 'grid' ? 'bg-white dark:bg-slate-900 text-brand-600 shadow-sm' : 'text-slate-400 hover:text-slate-600 dark:text-slate-400'}`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-2xl transition-all ${viewMode === 'list' ? 'bg-white dark:bg-slate-900 text-brand-600 shadow-sm' : 'text-slate-400 hover:text-slate-600 dark:text-slate-400'}`}
                >
                  <ListIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal Timeline Calendar (Reusable Component) */}
          <EventsCalendar
            playlists={playlists}
            happyHours={happyHours}
            loading={loading}
            onEventClick={(event) => {
              if (event.type === 'playlist') {
                handleEdit(event.original);
              } else {
                // Redirect to happy hour or just show info
                toast.info(`Happy Hour: ${event.original.name}`);
              }
            }}
          />

          {/* Main content: Screens LEFT (collapsible, closed by default), Playlists RIGHT */}
          <div className="flex flex-col lg:flex-row gap-4 items-start">
            {/* LEFT: Screens Panel */}
            {showScreensPanel && (
            <div data-testid="screens-panel" className="w-full lg:w-56 xl:w-60 shrink-0 relative">
              <button
                type="button"
                data-testid="screens-panel-close"
                aria-label="Restrânge panoul Ecrane"
                onClick={() => setShowScreensPanel(false)}
                className="hidden lg:flex absolute -right-3 top-5 w-6 h-6 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-full items-center justify-center shadow-md text-slate-500 dark:text-slate-400 hover:bg-brand-600 hover:border-brand-600 hover:text-white transition-colors z-20"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm lg:sticky lg:top-4">
                <div className="p-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Monitor className="w-4 h-4 text-brand-500 shrink-0" />
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 truncate">Ecrane</span>
                      <span className="text-[10px] tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-1.5 py-0.5 rounded-full font-bold shrink-0">{screens.length}</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Închide panoul Ecrane"
                      onClick={() => setShowScreensPanel(false)}
                      className="lg:hidden w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {/* Location filter */}
                  <div>
                    <Select value={screenLocationFilter} onValueChange={setScreenLocationFilter}>
                      <SelectTrigger className="w-full h-8 text-xs rounded-full">
                        <SelectValue placeholder="Toate locațiile" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Toate locațiile</SelectItem>
                        {locations
                          .filter(loc => screens.some(s => s.location_id === loc.id))
                          .map(loc => (
                            <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="p-1.5 max-h-[calc(100vh-280px)] overflow-y-auto space-y-2.5">
                  {(() => {
                    const filteredLocations = locations.filter(loc => {
                      if (!screens.some(s => s.location_id === loc.id)) return false;
                      if (screenLocationFilter !== 'all' && loc.id !== screenLocationFilter) return false;
                      return true;
                    });
                    if (filteredLocations.length === 0) {
                      return <p className="text-xs text-slate-400 text-center py-4">Nu există ecrane</p>;
                    }
                    return filteredLocations.map(location => {
                      const locationScreens = screens.filter(s => s.location_id === location.id);
                      if (locationScreens.length === 0) return null;
                      return (
                        <div key={location.id}>
                          <div className="flex items-center gap-1 px-2 mb-1">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">{location.name}</span>
                          </div>
                          <div className="space-y-1">
                            {locationScreens.map(screen => {
                              const zones = screenZones[screen.id] || [];
                              const activeZone = zones.find(z => z.content_type === 'playlist' && z.playlist_id);
                              const activePlaylist = activeZone ? playlists.find(p => p.id === activeZone.playlist_id) : null;
                              const activeContentZone = zones.find(z => z.content_type === 'single_content' && z.content_id);
                              const activeContent = activeContentZone ? content.find(c => c.id === activeContentZone.content_id) : null;
                              const activeName = activePlaylist?.name || activeContent?.title || null;

                              return (
                                <div
                                  key={screen.id}
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    setDroppingOnScreenId(screen.id);
                                  }}
                                  onDragLeave={() => setDroppingOnScreenId(null)}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    handleDropOnScreen(screen.id);
                                  }}
                                  className={`p-2 rounded-xl border-2 transition-all ${droppingOnScreenId === screen.id
                                    ? 'border-brand-400 bg-brand-50 scale-[1.02] shadow-lg'
                                    : draggedPlaylistId
                                      ? 'border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/50 hover:border-brand-300 hover:bg-brand-50/50'
                                      : 'border-transparent bg-slate-50/60 hover:bg-slate-100/80 dark:bg-slate-800/40 dark:hover:bg-slate-800/70'
                                    }`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <Monitor className={`w-4 h-4 shrink-0 ${droppingOnScreenId === screen.id ? 'text-brand-500' : 'text-slate-400'
                                      }`} />
                                    <div className="flex-1 min-w-0">
                                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 truncate">{screen.name}</p>
                                      {(() => {
                                        const live = getScreenLiveness(screen);
                                        const isLive = live.state === 'live';
                                        const isStalled = live.state === 'stalled';
                                        return (
                                          <div className="flex items-center gap-1">
                                            <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500' : isStalled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                                            <span className={`text-[9px] uppercase font-bold ${isStalled ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}>
                                              {isLive ? 'online' : isStalled ? 'semnal oprit' : 'offline'}
                                            </span>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                  {activeName && (
                                    <div className="mt-1 ml-5.5">
                                      <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold truncate block border ${
                                        activePlaylist?.color
                                          ? ''
                                          : 'bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                      }`}
                                        style={activePlaylist?.color ? {
                                          backgroundColor: `${activePlaylist.color}22`,
                                          color: activePlaylist.color,
                                          borderColor: `${activePlaylist.color}45`
                                        } : undefined}
                                      >
                                        {activeName}
                                      </span>
                                    </div>
                                  )}
                                  {!activeName && zones.length === 0 && (
                                    <div className="mt-1 ml-5.5">
                                      <span className="text-[10px] text-slate-400 dark:text-slate-500 italic">Neatribuit</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>
            )}

            {/* RIGHT: Playlists */}
            <div className="flex-1 min-w-0 w-full">
              {filteredPlaylists.length === 0 ? (
                <div className="glass-card p-12 text-center" data-testid="no-playlists">
                  <ListIcon className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                  <h3 className="text-xl font-semibold text-slate-800 dark:text-slate-200 mb-2">
                    Niciun playlist găsit
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400 mb-6">
                    Încearcă să schimbi filtrele sau adaugă un playlist nou
                  </p>
                </div>
              ) : viewMode === 'list' ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200/60 dark:border-slate-700/60 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm text-slate-600 dark:text-slate-400">
                      <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-xs uppercase font-bold text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-6 py-4 w-10">
                            <input
                              type="checkbox"
                              checked={filteredPlaylists.length > 0 && selectedPlaylists.length === filteredPlaylists.length}
                              onChange={toggleSelectAll}
                              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500"
                            />
                          </th>
                          <th className="px-6 py-4">Status</th>
                          <th className="px-6 py-4">Brand / Nume</th>
                          <th className="px-6 py-4">Creat de / Data</th>
                          <th className="px-6 py-4">Elemente</th>
                          <th className="px-6 py-4">Configurări</th>
                          <th className="px-6 py-4 text-right">Acțiuni</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredPlaylists.map((playlist) => (
                          <tr key={playlist.id} className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors ${selectedPlaylists.includes(playlist.id) ? 'bg-brand-50/30 dark:bg-brand-950/30' : ''}`}>
                            <td className="px-6 py-4">
                              <input
                                type="checkbox"
                                checked={selectedPlaylists.includes(playlist.id)}
                                onChange={() => toggleSelectPlaylist(playlist.id)}
                                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500"
                              />
                            </td>
                            <td className="px-6 py-4">
                              {(() => {
                                const hasItems = playlist.items && playlist.items.length > 0;
                                const isAssignedToScreens = screens.some(s => isPlaylistOnScreen(playlist.id, s.id));
                                const isActive = hasItems && isAssignedToScreens && playlist.status === 'active';
                                return (
                                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-2xl text-[10px] font-bold uppercase tracking-wider ${isActive ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'}`}>
                                    <div className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'}`}></div>
                                    {isActive ? 'Activ' : 'Inactiv'}
                                  </span>
                                );
                              })()}
                            </td>
                            <td className="px-6 py-4 font-semibold text-slate-800 dark:text-slate-200">
                              <div className="flex items-center gap-3">
                                {playlist.brand && getBrandLogo(playlist.brand) && (
                                  <div className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center bg-white dark:bg-slate-900 overflow-hidden shrink-0 shadow-md">
                                    <img src={getBrandLogo(playlist.brand)} alt="" className="w-full h-full object-cover rounded-full" />
                                  </div>
                                )}
                                <div className="flex flex-col">
                                  {playlist.brand && <span className="text-[10px] font-bold text-brand-600 uppercase mb-0.5">{playlist.brand}</span>}
                                  <span>{playlist.name}</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex flex-col text-xs">
                                <span className="text-slate-700 dark:text-slate-300 font-medium">{playlist.created_by_name || 'System'}</span>
                                <span className="text-slate-400">
                                  {playlist.created_at ? new Date(playlist.created_at).toLocaleDateString('ro-RO') : '-'}
                                </span>
                                {playlist.is_scheduled && playlist.start_at && (
                                  <div className="mt-1 flex items-center gap-1 text-brand-600 font-bold">
                                    <Clock className="w-3 h-3" />
                                    <span>{format(new Date(playlist.start_at), 'dd.MM HH:mm', { locale: ro })}</span>
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-tight">
                                {playlist.items?.length || 0} elemente • {formatDuration(calculateTotalDuration(playlist.items))}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex gap-1.5">
                                {playlist.loop && (
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md font-bold uppercase tracking-tighter">
                                    Loop
                                  </span>
                                )}
                                {playlist.autoplay && (
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md font-bold uppercase tracking-tighter">
                                    Autoplay
                                  </span>
                                )}
                                {playlist.is_scheduled && (
                                  <span className="text-[10px] text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800/70 px-2 py-0.5 rounded-md font-bold uppercase tracking-tighter flex items-center gap-1">
                                    <CalendarIcon className="w-2.5 h-2.5" />
                                    Programat
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <div className="relative">
                                  <button
                                    onClick={() => setScreenAssignOpen(screenAssignOpen === playlist.id ? null : playlist.id)}
                                    className={`p-2 hover:bg-white dark:bg-slate-900 border border-transparent hover:border-slate-200 dark:border-slate-700 rounded-full transition-all shadow-sm hover:shadow ${screens.filter(s => isPlaylistOnScreen(playlist.id, s.id)).length > 0 ? 'text-brand-500' : 'text-slate-500 dark:text-slate-400 hover:text-brand-600'}`}
                                    title="Setare pe ecran"
                                  >
                                    <Airplay className="w-4 h-4" />
                                    {screens.filter(s => isPlaylistOnScreen(playlist.id, s.id)).length > 0 && (
                                      <span className="absolute -top-1 -right-1 bg-brand-500 text-white text-[8px] w-3.5 h-3.5 rounded-full flex items-center justify-center font-bold">
                                        {screens.filter(s => isPlaylistOnScreen(playlist.id, s.id)).length}
                                      </span>
                                    )}
                                  </button>
                                </div>
                                <button
                                  onClick={() => setSlideshowPlaylist(playlist)}
                                  className="p-2 hover:bg-blue-50 dark:hover:bg-blue-900/30 border border-transparent hover:border-blue-100 dark:border-blue-800 rounded-full transition-all text-slate-400 hover:text-blue-600 shadow-sm hover:shadow"
                                  title="Previzualizează Playlist (Slideshow)"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleToggleStatus(playlist)}
                                  className={`p-2 hover:bg-white dark:bg-slate-900 border border-transparent hover:border-slate-200 dark:border-slate-700 rounded-full transition-all shadow-sm hover:shadow ${playlist.status === 'active' ? 'text-rose-500 hover:text-rose-600' : 'text-emerald-500 hover:text-emerald-600'}`}
                                  title={playlist.status === 'active' ? 'Oprește' : 'Activează'}
                                >
                                  <div className={`w-3 h-3 ${playlist.status === 'active' ? 'bg-rose-500' : 'bg-emerald-500'} rounded-sm`}></div>
                                </button>
                                <button
                                  onClick={() => handleDuplicate(playlist)}
                                  className="p-2 hover:bg-white dark:bg-slate-900 border border-transparent hover:border-slate-200 dark:border-slate-700 rounded-full transition-all text-slate-500 dark:text-slate-400 hover:text-brand-600 shadow-sm hover:shadow"
                                  title="Duplică"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleEdit(playlist)}
                                  className="p-2 hover:bg-white dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 rounded-full transition-all text-slate-500 dark:text-slate-400 hover:text-brand-600 shadow-sm hover:shadow"
                                  title="Editează"
                                >
                                  <Edit className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDelete(playlist.id)}
                                  className="p-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-100 dark:hover:border-rose-900/50 rounded-full transition-all text-slate-400 hover:text-rose-600"
                                  title="Șterge"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="space-y-8">
                  {sortedPlaylistLocationGroups.map(([locationKey, groupPlaylists]) => (
                    <div key={locationKey}>
                      {/* Location Header */}
                      <div className="flex items-center gap-3 mb-4">
                        <div className="flex items-center gap-2 bg-white dark:bg-slate-900 px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
                          <MapPin className="w-4 h-4 text-brand-500" />
                          <span className="text-sm font-bold text-slate-700 dark:text-slate-300">{getLocationName(locationKey === '__none__' ? null : locationKey)}</span>
                          <span className="text-[10px] font-bold text-white bg-brand-500 px-2 py-0.5 rounded-full">{groupPlaylists.length}</span>
                        </div>
                        <div className="flex-1 h-px bg-gradient-to-r from-slate-200 dark:from-slate-700 to-transparent"></div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {groupPlaylists.map((playlist) => {
                          // Check if playlist is truly active: has items AND is assigned to screens
                          const hasItems = playlist.items && playlist.items.length > 0;
                          const isAssignedToScreens = screens.some(s => isPlaylistOnScreen(playlist.id, s.id));
                          const isActive = hasItems && isAssignedToScreens && playlist.status === 'active';
                          const totalDuration = calculateTotalDuration(playlist.items);
                          const brandName = Array.isArray(playlist.brand) ? playlist.brand[0] : playlist.brand;
                          const brandLogo = getBrandLogo(brandName);

                          // Calculate duration/remaining time
                          let timeInfo = null;
                          if (playlist.is_scheduled && playlist.start_at) {
                            const start = new Date(playlist.start_at);
                            const end = playlist.end_at ? new Date(playlist.end_at) : null;
                            const now = new Date();

                            if (now < start) {
                              const diff = start - now;
                              const days = Math.floor(diff / (1000 * 60 * 60 * 24));
                              const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                              timeInfo = <span className="text-amber-600 font-bold">Începe în {days}z {hours}h</span>;
                            } else if (end && now > end) {
                              timeInfo = <span className="text-slate-400 font-bold">Finalizat</span>;
                            } else if (end) {
                              const diff = end - now;
                              const days = Math.floor(diff / (1000 * 60 * 60 * 24));
                              const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                              timeInfo = <span className="text-emerald-600 font-bold">Rămas: {days}z {hours}h</span>;
                            } else {
                              timeInfo = <span className="text-emerald-600 font-bold">Rulează continuu</span>;
                            }
                          }

                          return (
                            <div
                              key={playlist.id}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', playlist.id);
                                setDraggedPlaylistId(playlist.id);
                              }}
                              onDragEnd={() => {
                                setDraggedPlaylistId(null);
                                setDroppingOnScreenId(null);
                              }}
                              className={`bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 transition-all hover:shadow-lg group flex flex-col relative overflow-hidden cursor-grab active:cursor-grabbing ${draggedPlaylistId === playlist.id ? 'opacity-50 scale-95' : ''} ${selectedPlaylists.includes(playlist.id) ? 'ring-2 ring-brand-500 shadow-xl scale-[1.02]' : ''}`}
                              style={{
                                boxShadow: selectedPlaylists.includes(playlist.id) ? `0 15px 40px -10px ${(playlist.color || '#EF4444')}80` : 'none',
                                '--playlist-color': playlist.color || '#EF4444'
                              }}
                              data-testid={`playlist-card-${playlist.id}`}
                            >
                              {/* Colored Header Bar with Playlist Name */}
                              <div
                                className="w-full px-3 py-2.5 rounded-t-xl flex items-center gap-2 min-w-0"
                                style={{ background: `linear-gradient(135deg, ${playlist.color || '#EF4444'} 0%, ${playlist.color || '#EF4444'}cc 100%)` }}
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedPlaylists.includes(playlist.id)}
                                  onChange={() => toggleSelectPlaylist(playlist.id)}
                                  className="rounded text-white focus:ring-white/50 w-4 h-4 cursor-pointer shrink-0"
                                />
                                <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700 shadow-md ${brandLogo ? 'bg-white dark:bg-slate-900' : 'bg-white/20 dark:bg-slate-900/20'}`}>
                                  {brandLogo ? (
                                    <img src={brandLogo} alt={brandName} className="w-full h-full object-cover rounded-full" />
                                  ) : (
                                    <Film className="w-4 h-4 text-white/80" />
                                  )}
                                </div>
                                <span className="text-xs font-bold text-white line-clamp-1 flex-1 min-w-0 leading-tight drop-shadow-sm" title={playlist.name}>{playlist.name}</span>
                                <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${isActive ? 'bg-emerald-300 shadow-[0_0_6px_rgba(52,211,153,0.6)]' : 'bg-white/30 dark:bg-slate-900/30'}`} title={isActive ? 'Activ' : 'Inactiv'}></div>
                              </div>
                              <div className="p-4 flex-1">
                                <div className="flex items-start justify-between mb-3">

                                  <div className="flex gap-1 shrink-0">
                                    <button
                                      onClick={() => setScreenAssignOpen(screenAssignOpen === playlist.id ? null : playlist.id)}
                                      className={`relative h-7 w-7 p-1.5 rounded-full transition-all ${screens.filter(s => isPlaylistOnScreen(playlist.id, s.id)).length > 0 ? 'text-brand-500 hover:bg-brand-100' : 'text-slate-400 hover:text-brand-600 hover:bg-brand-50'}`}
                                      title="Atribuie ecrane"
                                    >
                                      <Airplay className="w-4 h-4" />
                                      {screens.filter(s => isPlaylistOnScreen(playlist.id, s.id)).length > 0 && (
                                        <span className="absolute -top-0.5 -right-0.5 bg-brand-500 text-white text-[8px] w-3.5 h-3.5 rounded-full flex items-center justify-center font-bold">
                                          {screens.filter(s => isPlaylistOnScreen(playlist.id, s.id)).length}
                                        </span>
                                      )}
                                    </button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                                      onClick={() => setSlideshowPlaylist(playlist)}
                                      title="Previzualizează Playlist (Slideshow)"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-amber-600 hover:bg-amber-50" onClick={() => handleEdit(playlist)} title="Editează">
                                      <Edit className="w-3.5 h-3.5" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50" onClick={() => handleDelete(playlist.id)} title="Șterge">
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </div>
                                </div>
                                {/* Content Previews - Clickable Lightbox */}
                                <div className="grid grid-cols-4 gap-1 mb-3 h-12">
                                  {playlist.items?.slice(0, 4).map((playItem, idx) => {
                                    const contentItem = content.find(c => c.id === playItem.content_id);
                                    if (!contentItem) return <div key={idx} className="bg-slate-50 dark:bg-slate-800/50 rounded"></div>;
                                    const mediaThumb = resolveMediaUrl(contentItem.thumbnail_url || contentItem.file_url);
                                    const mediaFile = resolveMediaUrl(contentItem.file_url);
                                    return (
                                      <div
                                        key={idx}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPreviewMediaItem(contentItem);
                                        }}
                                        className="relative rounded overflow-hidden bg-black h-full border border-slate-100 dark:border-slate-800 cursor-pointer group/cardthumb transition-all hover:ring-2 hover:ring-brand-500 shadow-xs"
                                        title={`Click pentru mărire: ${contentItem.title || 'Fișier'}`}
                                      >
                                        {contentItem.type === 'video' ? (
                                          contentItem.thumbnail_url ? (
                                            <img src={mediaThumb} alt="" className="w-full h-full object-cover opacity-80 group-hover/cardthumb:scale-105 transition-transform" />
                                          ) : (
                                            <video src={mediaFile} className="w-full h-full object-cover opacity-80" muted autoPlay loop playsInline preload="metadata" />
                                          )
                                        ) : (
                                          <img src={mediaThumb} alt="" className="w-full h-full object-cover opacity-80 group-hover/cardthumb:scale-105 transition-transform" />
                                        )}
                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/cardthumb:opacity-100 flex items-center justify-center transition-opacity">
                                          <Eye className="w-3.5 h-3.5 text-white drop-shadow" />
                                        </div>
                                      </div>
                                    );
                                  })}
                                  {[...Array(Math.max(0, 4 - (playlist.items?.length || 0)))].map((_, idx) => (
                                    <div key={`empty-${idx}`} className="bg-slate-50 dark:bg-slate-800/50 rounded border border-slate-100/50 dark:border-slate-800/50"></div>
                                  ))}
                                </div>

                                <div className="grid grid-cols-2 gap-2 mb-3">
                                  <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-2 border border-slate-100 dark:border-slate-800">
                                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-0.5">Conținut</p>
                                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                                      <ListIcon className="w-3.5 h-3.5" />
                                      <span className="text-xs font-semibold">{playlist.items?.length || 0} elemente</span>
                                    </div>
                                  </div>
                                  <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-2 border border-slate-100 dark:border-slate-800">
                                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-0.5">Durată</p>
                                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                                      <Clock className="w-3.5 h-3.5" />
                                      <span className="text-xs font-semibold">{formatDuration(totalDuration)}</span>
                                    </div>
                                  </div>
                                </div>

                                {playlist.is_scheduled && (
                                  <div className="flex flex-col gap-1.5 text-xs p-2.5 rounded-2xl border transition-all text-slate-800 dark:text-slate-100"
                                    style={{
                                      backgroundColor: `${playlist.color || '#EF4444'}18`,
                                      borderColor: `${playlist.color || '#EF4444'}38`,
                                    }}>
                                    <div className="flex items-center gap-2 font-bold">
                                      <CalendarIcon className="w-3.5 h-3.5 shrink-0" style={{ color: playlist.color || '#EF4444' }} />
                                      <span className="tabular-nums">
                                        {playlist.start_at ? format(new Date(playlist.start_at), 'dd MMM HH:mm', { locale: ro }) : 'Acum'}
                                        {' - '}
                                        {playlist.end_at ? format(new Date(playlist.end_at), 'dd MMM HH:mm', { locale: ro }) : '∞'}
                                      </span>
                                    </div>
                                    {timeInfo && <div className="text-[10px] pl-5 font-bold opacity-95">{timeInfo}</div>}
                                  </div>
                                )}
                              </div>

                              <div className="p-3 border-t flex items-center justify-end gap-2 rounded-b-xl"
                                style={{ backgroundColor: playlist.color || '#EF4444', borderColor: playlist.color || '#EF4444' }}
                              >
                                <div className="flex items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleToggleStatus(playlist)}
                                    className="h-8 px-3 text-xs font-bold text-white/90 hover:text-white hover:bg-white/20 dark:bg-slate-900/20"
                                  >
                                    {isActive ? 'Stop' : 'Activează'}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDuplicate(playlist)}
                                    title="Duplică playlist"
                                    aria-label="Duplică playlist"
                                    className="h-9 w-9 rounded-full text-white/85 hover:text-white hover:bg-white/20"
                                  >
                                    <Copy className="w-4 h-4" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
          <ConfirmDialog />
        </DashboardLayout>

      {/* Screen Assignment Dialog */}
      < Dialog open={!!screenAssignOpen
      } onOpenChange={(open) => { if (!open) setScreenAssignOpen(null); }}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <Airplay className="w-5 h-5 text-brand-500" />
              Selectați ecranele
            </DialogTitle>
            <DialogDescription>
              {(() => {
                const p = playlists.find(p => p.id === screenAssignOpen);
                return p ? `Atribuiți "${p.name}" pe ecranele dorite` : '';
              })()}
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 -mx-6 px-6">
            {locations.filter(loc => screens.some(s => s.location_id === loc.id)).map(location => {
              const locationScreens = screens.filter(s => s.location_id === location.id);
              return (
                <div key={location.id} className="mb-4">
                  <div className="flex items-center gap-2 mb-2 px-1">
                    <MapPin className="w-4 h-4 text-slate-400" />
                    <span className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{location.name}</span>
                    <span className="text-xs text-slate-400">({locationScreens.length})</span>
                  </div>
                  <div className="space-y-1">
                    {locationScreens.map(screen => {
                      const assigned = isPlaylistOnScreen(screenAssignOpen, screen.id);
                      return (
                        <label
                          key={screen.id}
                          className={`flex items-center gap-3 px-4 py-3 rounded-2xl cursor-pointer transition-all border-2 ${assigned
                            ? 'bg-brand-50 border-brand-200 shadow-sm'
                            : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 dark:bg-slate-800/50'
                            }`}
                        >
                          <input
                            type="checkbox"
                            checked={assigned}
                            onChange={() => handleToggleScreenAssign(screenAssignOpen, screen.id)}
                            className="rounded text-brand-500 w-4 h-4"
                          />
                          <Monitor className={`w-5 h-5 ${assigned ? 'text-brand-500' : 'text-slate-400'}`} />
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-bold ${assigned ? 'text-brand-700' : 'text-slate-700 dark:text-slate-300'}`}>{screen.name}</p>
                          </div>
                          {(() => {
                            const live = getScreenLiveness(screen);
                            const isLive = live.state === 'live';
                            const isStalled = live.state === 'stalled';
                            return (
                              <div className="flex items-center gap-1.5">
                                <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500' : isStalled ? 'bg-amber-500' : 'bg-slate-300'}`} />
                                <span className={`text-xs font-bold uppercase ${isLive ? 'text-emerald-600' : isStalled ? 'text-amber-600' : 'text-slate-400'}`}>
                                  {isLive ? 'online' : isStalled ? 'semnal oprit' : 'offline'}
                                </span>
                              </div>
                            );
                          })()}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog >

      {/* Simulation Modal */}
      {
        showSimulation && (
          <Dialog open={showSimulation} onOpenChange={setShowSimulation}>
            <DialogContent className="max-w-[95vw] max-h-[95vh] p-0 overflow-hidden">
              <DialogHeader className="sr-only">
                <DialogTitle>Simulare Live Playlist-uri</DialogTitle>
                <DialogDescription>Previzualizare live a ecranelor care afișează playlist-urile selectate</DialogDescription>
              </DialogHeader>
              <div className="relative w-full h-[90vh]">
                <PlaylistSimulation
                  playlistIds={selectedPlaylists}
                  playlists={playlists}
                  onClose={() => setShowSimulation(false)}
                />
              </div>
            </DialogContent>
          </Dialog>
        )
      }

      {/* Media Lightbox Modal for Photo, Video, YouTube, Web */}
      {previewMediaItem && (
        <MediaLightboxModal 
          item={previewMediaItem} 
          onClose={() => setPreviewMediaItem(null)} 
        />
      )}

      {/* Interactive 16:9 Playlist Slideshow Player */}
      {slideshowPlaylist && (
        <PlaylistSlideshowModal
          playlist={slideshowPlaylist}
          content={content}
          onClose={() => setSlideshowPlaylist(null)}
          onPreviewItem={(item) => setPreviewMediaItem(item)}
          onSwitchToScreenSim={() => {
            setSelectedPlaylists([slideshowPlaylist.id]);
            setShowSimulation(true);
            setSlideshowPlaylist(null);
          }}
        />
      )}
    </>
  );
};
