import React, { useState, useEffect, useRef, useCallback } from 'react';
import { DashboardLayout } from '../components/DashboardLayout';
import { FolderSidebar } from '../components/FolderSidebar';
import { FolderDialog } from '../components/FolderDialog';
import { 
  Upload, Link as LinkIcon, FileImage, Film, Trash2, Plus, LayoutGrid, 
  List as ListIcon, Eye, Folder, FolderPlus, Edit2, FolderOpen, Search, 
  X, Loader2, Clock, Zap, CheckCircle2, FileUp, ChevronLeft, ChevronRight,
  Download, Copy, Check, ZoomIn, Play, Pause, Image as ImageIcon, AlertTriangle
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '../components/ui/dialog';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select'; import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { SlideshowConfigDialog } from '../components/SlideshowConfigDialog';
import { Switch } from '../components/ui/switch';
import { useConfirm } from '../hooks/useConfirm';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../components/ui/hover-card';

export const getFileUrl = (fileUrl) => {
  if (!fileUrl) return '';
  const SUPABASE_CONTENT = 'https://isdzbwxjtfrykyoeevmy.supabase.co/storage/v1/object/public/content/';
  const SUPABASE_AUDIO = 'https://isdzbwxjtfrykyoeevmy.supabase.co/storage/v1/object/public/audio/';
  const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (!isLocal) {
    if (fileUrl.startsWith(SUPABASE_CONTENT)) return '/supabase-media/' + fileUrl.substring(SUPABASE_CONTENT.length);
    if (fileUrl.startsWith(SUPABASE_AUDIO)) return '/supabase-audio/' + fileUrl.substring(SUPABASE_AUDIO.length);
  }
  const backend = process.env.REACT_APP_BACKEND_URL || (isLocal ? 'http://localhost:8002' : '');
  if (fileUrl.startsWith('/api/uploads') || fileUrl.startsWith('/uploads')) {
    return `${backend}${fileUrl.startsWith('/') ? '' : '/'}${fileUrl}`;
  }
  if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://') || fileUrl.startsWith('data:')) {
    return fileUrl;
  }
  return `${backend}${fileUrl.startsWith('/') ? '' : '/'}${fileUrl}`;
};

export const isSafeHttpUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const getYouTubeEmbedUrl = (url) => {
  if (!url) return '';
  if (url.includes('youtube.com/embed/')) return url;
  const regExp = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/;
  const match = url.match(regExp);
  return match && match[1] ? `https://www.youtube.com/embed/${match[1]}?autoplay=1&enablejsapi=1` : (isSafeHttpUrl(url) ? url : '');
};

const ContentHoverPreview = ({ item, onClick, videoAutoplay = false }) => {
  const [hasError, setHasError] = useState(false);

  if (!item) return null;
  const resolvedUrl = getFileUrl(item.file_url);
  const resolvedThumb = getFileUrl(item.thumbnail_url || item.file_url);

  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label={`Previzualizează ${item.title}`}
          className="w-16 h-10 rounded-xl overflow-hidden bg-slate-900 cursor-pointer flex items-center justify-center border border-slate-200 dark:border-slate-800 shadow-xs transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 group/thumb relative"
          title="Click pentru previzualizare mărită"
        >
          {hasError ? (
            <div className="w-full h-full flex items-center justify-center bg-rose-950/80 text-[8px] font-bold text-rose-300">
              EROARE
            </div>
          ) : item.type === 'youtube' ? (
            <div className="w-full h-full bg-red-950 flex items-center justify-center text-red-400 font-bold text-[10px]">
              <Film className="w-4 h-4 mr-0.5" /> YT
            </div>
          ) : item.type === 'web' ? (
            <div className="w-full h-full bg-blue-950 flex items-center justify-center text-blue-400 font-bold text-[10px]">
              <LayoutGrid className="w-4 h-4 mr-0.5" /> WEB
            </div>
          ) : item.type === 'image' ? (
            <>
              <img
                src={resolvedUrl}
                alt=""
                className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform"
                onError={() => setHasError(true)}
              />
              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center transition-opacity">
                <Eye className="w-3.5 h-3.5 text-white drop-shadow" />
              </div>
            </>
          ) : (
            <>
              {item.thumbnail_url ? (
                <img
                  src={resolvedThumb}
                  alt=""
                  className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform"
                  onError={() => setHasError(true)}
                />
              ) : (
                <video
                  src={resolvedUrl}
                  className="w-full h-full object-cover"
                  muted
                  playsInline
                  preload="metadata"
                  onError={() => setHasError(true)}
                />
              )}
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                <div className="bg-white/30 dark:bg-slate-900/30 backdrop-blur-sm rounded-full p-0.5 group-hover/thumb:scale-110 transition-transform">
                  <Film className="w-3 h-3 text-white" />
                </div>
              </div>
              <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center transition-opacity">
                <Eye className="w-3.5 h-3.5 text-white drop-shadow" />
              </div>
            </>
          )}
        </button>
      </HoverCardTrigger>

      <HoverCardContent side="right" sideOffset={12} className="w-72 p-2 bg-slate-950 border border-slate-800 shadow-2xl z-[100] rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 pointer-events-none text-slate-100">
        {item.type === 'video' ? (
          <div className="rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center relative">
            <video
              src={resolvedUrl}
              className="w-full h-full object-contain"
              autoPlay
              muted
              loop
              playsInline
            />
            {item.duration && (
              <span className="absolute bottom-1 right-1 bg-black/70 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                {item.duration}s
              </span>
            )}
          </div>
        ) : item.type === 'youtube' ? (
          <div className="p-3 text-center text-xs text-slate-300">
            <Film className="w-8 h-8 text-red-500 mx-auto mb-1" />
            <p className="font-bold truncate">{item.title}</p>
            <p className="text-[10px] text-slate-400">YouTube Video</p>
          </div>
        ) : (
          <div className="rounded-xl overflow-hidden bg-black flex items-center justify-center">
            <img src={resolvedUrl} alt="" className="w-full h-auto max-h-[240px] object-contain" />
          </div>
        )}
        <div className="mt-2 px-1 flex items-center justify-between text-[10px] text-slate-400">
          <span className="truncate max-w-[170px] font-medium text-slate-300">{item.title}</span>
          <span className="text-brand-400 font-bold uppercase tracking-wider">Click pt. mărire</span>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
};

const ContentLightboxModal = ({ item, items = [], folders = [], onClose, onNavigate, onEdit }) => {
  const [copied, setCopied] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  // Find index in current item list
  const currentIndex = items.findIndex(i => i.id === item?.id);
  const totalCount = items.length;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < totalCount - 1 && currentIndex >= 0;

  const handlePrev = useCallback(() => {
    if (hasPrev) {
      setIsZoomed(false);
      onNavigate(items[currentIndex - 1]);
    }
  }, [hasPrev, currentIndex, items, onNavigate]);

  const handleNext = useCallback(() => {
    if (hasNext) {
      setIsZoomed(false);
      onNavigate(items[currentIndex + 1]);
    }
  }, [hasNext, currentIndex, items, onNavigate]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, handlePrev, handleNext]);

  if (!item) return null;

  const resolvedUrl = getFileUrl(item.file_url);
  const itemFolder = folders.find(f => String(f.id) === String(item.folder_id));
  const fileSizeMb = item.file_size ? (item.file_size / (1024 * 1024)).toFixed(1) : null;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(resolvedUrl);
    setCopied(true);
    toast.success('Link-ul a fost copiat în clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div 
      className="fixed inset-0 z-[99999] bg-black/95 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 md:p-6 animate-in fade-in duration-200 select-none"
      onClick={onClose}
    >
      <div 
        className="relative max-w-6xl w-full bg-slate-950/95 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[96vh] text-slate-100"
        onClick={e => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-800/80 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-brand-500/10 text-brand-400 shrink-0">
              {item.type === 'video' ? (
                <Film className="w-5 h-5 text-brand-400" />
              ) : item.type === 'youtube' ? (
                <Film className="w-5 h-5 text-red-500" />
              ) : item.type === 'web' ? (
                <LayoutGrid className="w-5 h-5 text-blue-400" />
              ) : (
                <ImageIcon className="w-5 h-5 text-brand-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-white truncate" title={item.title}>
                  {item.title}
                </h3>
                {totalCount > 1 && currentIndex >= 0 && (
                  <span className="text-[11px] bg-slate-800 text-slate-300 font-semibold px-2 py-0.5 rounded-full border border-slate-700 shrink-0">
                    {currentIndex + 1} / {totalCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap mt-0.5">
                <span className="uppercase font-bold tracking-wider text-brand-400 text-[10px] bg-brand-500/10 px-1.5 py-0.5 rounded">
                  {item.type}
                </span>
                {item.duration ? <span>• {item.duration}s durată</span> : null}
                {item.category ? <span className="capitalize">• {item.category}</span> : null}
                {itemFolder ? (
                  <span className="flex items-center gap-1 text-slate-300">
                    • <Folder className="w-3 h-3 inline text-indigo-400" /> {itemFolder.name}
                  </span>
                ) : null}
                {fileSizeMb ? <span>• {fileSizeMb} MB</span> : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onEdit && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => onEdit(item)}
                className="h-10 w-10 md:h-9 md:w-9 rounded-full text-slate-300 hover:text-white hover:bg-slate-800"
                title="Editează titlu / brand"
                aria-label="Editează titlu / brand"
              >
                <Edit2 className="w-4 h-4" />
              </Button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 md:w-9 md:h-9 flex items-center justify-center rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
              title="Închide (Esc)"
              aria-label="Închide previzualizarea"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Center Media Area with Floating Prev/Next Buttons */}
        <div className="relative flex-1 min-h-[300px] sm:min-h-[380px] max-h-[calc(92vh-130px)] bg-black/80 flex items-center justify-center p-2 sm:p-4 overflow-hidden group/stage">
          {/* Previous Button */}
          {hasPrev && (
            <button
              type="button"
              onClick={handlePrev}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full flex items-center justify-center bg-slate-900/80 hover:bg-brand-600 text-white border border-slate-700/80 shadow-2xl transition-all opacity-80 group-hover/stage:opacity-100 hover:scale-110 active:scale-95"
              title="Anteriorul (Săgeată Stânga)"
              aria-label="Element anterior"
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          )}

          {/* Next Button */}
          {hasNext && (
            <button
              type="button"
              onClick={handleNext}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full flex items-center justify-center bg-slate-900/80 hover:bg-brand-600 text-white border border-slate-700/80 shadow-2xl transition-all opacity-80 group-hover/stage:opacity-100 hover:scale-110 active:scale-95"
              title="Următorul (Săgeată Dreapta)"
              aria-label="Element următor"
            >
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          )}

          {/* Actual Media Content */}
          <div className="w-full h-full flex items-center justify-center">
            {item.type === 'video' ? (
              <video
                key={item.id}
                src={resolvedUrl}
                controls
                autoPlay
                playsInline
                loop
                preload="metadata"
                className="w-full h-full max-h-[72vh] object-contain rounded-2xl shadow-2xl"
              >
                Browserul nu suportă redarea acestui fișier video.
              </video>
            ) : item.type === 'youtube' ? (
              <iframe
                key={item.id}
                src={getYouTubeEmbedUrl(item.file_url)}
                title={item.title}
                className="w-full aspect-video max-h-[72vh] rounded-2xl border-0 shadow-2xl"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : item.type === 'web' ? (
              isSafeHttpUrl(item.file_url) ? (
                <iframe
                  key={item.id}
                  src={item.file_url}
                  title={item.title}
                  sandbox="allow-scripts allow-same-origin allow-forms"
                  referrerPolicy="no-referrer"
                  className="w-full h-[65vh] rounded-2xl border-0 bg-white shadow-2xl"
                />
              ) : (
                <div className="p-6 rounded-2xl bg-rose-950/70 border border-rose-700/50 text-rose-200 text-sm text-center">
                  Link extern invalid. Sunt permise doar adrese http:// sau https://.
                </div>
              )
            ) : (
              <img
                key={item.id}
                src={resolvedUrl}
                alt={item.title}
                onClick={() => setIsZoomed(!isZoomed)}
                className={`max-w-full max-h-[72vh] object-contain rounded-2xl shadow-2xl transition-transform duration-300 cursor-zoom-in ${isZoomed ? 'scale-125 cursor-zoom-out' : 'scale-100'}`}
                title="Click pentru zoom"
              />
            )}
          </div>
        </div>

        {/* Footer Bar with Details & Actions */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-800/80 bg-slate-900/80 shrink-0 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-3 truncate max-w-[50%]">
            <span className="truncate tabular-nums text-[11px] text-slate-400" title={resolvedUrl}>
              {item.file_url?.split('/').pop() || item.title}
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <Button
              size="sm"
              variant="outline"
              onClick={handleCopyLink}
              className="h-9 px-3.5 text-xs font-semibold rounded-full border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-200 gap-1.5"
              title="Copiază link-ul direct către fișier"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copiat!' : 'Copiază Link'}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={onClose}
              className="h-9 px-4 text-xs font-bold rounded-full bg-brand-600 hover:bg-brand-500 text-white"
            >
              Închide
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const Content = () => {
    const { confirm, ConfirmDialog } = useConfirm();
  const { isAdmin } = useAuth();
  const [content, setContent] = useState([]);
  const [folders, setFolders] = useState([]);
  const [selectedFolder, setSelectedFolder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [showFolderDialog, setShowFolderDialog] = useState(false);
  const [editingFolder, setEditingFolder] = useState(null);
  const [uploadMethod, setUploadMethod] = useState('file');
  const [uploading, setUploading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    type: 'image',
    category: 'other',
    duration: '10',
    file_url: '',
    folder_id: selectedFolder?.id || 'none',
    brand: []
  });
  const [folderFormData, setFolderFormData] = useState({
    name: '',
    description: '',
    color: '#6366f1',
    icon: 'folder'
  });
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isPageDragging, setIsPageDragging] = useState(false);
  const modalDragCounter = useRef(0);
  const pageDragCounter = useRef(0);
  const fileInputRef = useRef(null);
  const [uploadProgress, setUploadProgress] = useState({
    currentFileIndex: 0,
    totalFiles: 0,
    currentFileName: '',
    currentFileSize: 0,
    currentFileLoaded: 0,
    filePercent: 0,
    totalBatchBytes: 0,
    totalLoadedBytes: 0,
    overallPercent: 0,
    speedBytesPerSec: 0,
    remainingSeconds: 0,
    remainingFiles: 0,
    statusText: ''
  });
  const [previewItem, setPreviewItem] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [viewMode, setViewMode] = useState('list');
  const [videoAutoplay, setVideoAutoplay] = useState(false);
  const [selectedItems, setSelectedItems] = useState(new Set());
  const [sortConfig, setSortConfig] = useState({ key: 'created_at', direction: 'desc' });
  const [screens, setScreens] = useState([]);
  const [renamingItem, setRenamingItem] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [editBrands, setEditBrands] = useState([]);
  const [showRenameDialog, setShowRenameDialog] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(() => {
    const saved = localStorage.getItem('contentItemsPerPage');
    if (saved === 'all') return 'all';
    return saved ? parseInt(saved) : 10; // Default to 10
  });
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showImages, setShowImages] = useState(true);
  const [showVideos, setShowVideos] = useState(true);
  const [brands, setBrands] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [showSlideshowDialog, setShowSlideshowDialog] = useState(false);
  const [pendingSlideshowScreen, setPendingSlideshowScreen] = useState(null);

  // Safe Delete States
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [usageInfo, setUsageInfo] = useState({ screens: [], playlists: [] });
  const [isCheckingUsage, setIsCheckingUsage] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [forceDeleteConfirm, setForceDeleteConfirm] = useState(false);

  useEffect(() => {
    loadContent();
    loadFolders();
    loadScreens();
    loadBrands();
    loadPlaylists();
  }, []);

  useEffect(() => {
    if (!uploading) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [uploading]);

  const loadContent = async () => {
    try {
      const response = await api.get('/content');
      setContent(response.data);
    } catch (error) {
      toast.error('Eroare la încărcarea conținutului');
    } finally {
      setLoading(false);
    }
  };

  const loadFolders = async () => {
    try {
      const response = await api.get('/content/folders');
      setFolders(response.data);
    } catch (error) {
      console.error('Error loading folders:', error);
    }
  };

  const loadScreens = async () => {
    try {
      const response = await api.get('/screens');
      setScreens(response.data);
    } catch (error) {
      console.error('Error loading screens:', error);
    }
  };
  const loadBrands = async () => {
    try {
      const response = await api.get('/brands');
      setBrands(response.data);
    } catch (error) {
      console.error('Error loading brands:', error);
    }
  };

  const loadPlaylists = async () => {
    try {
      const response = await api.get('/playlists');
      setPlaylists(response.data);
    } catch (error) {
      console.error('Error loading playlists:', error);
    }
  };

  const getBrandLogo = (brandName) => {
    const brand = brands.find(b => b.name === brandName);
    return brand?.logo_url;
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    try {
      await api.post('/content/folders', folderFormData);
      toast.success('Folder creat!');
      setShowFolderDialog(false);
      resetFolderForm();
      loadFolders();
    } catch (error) {
      toast.error('Eroare la crearea folderului');
    }
  };

  const handleUpdateFolder = async (e) => {
    e.preventDefault();
    try {
      await api.patch(`/content/folders/${editingFolder.id}`, folderFormData);
      toast.success('Folder actualizat!');
      setShowFolderDialog(false);
      resetFolderForm();
      loadFolders();
    } catch (error) {
      toast.error('Eroare la actualizarea folderului');
    }
  };

  const handleIconUpload = async (file) => {
    const allowedIconTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedIconTypes.includes(file.type)) {
      toast.error('Tip invalid pentru iconiță. Folosește JPG, PNG, WEBP sau GIF.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Iconița depășește limita de 5 MB.');
      return;
    }
    try {
      const formData = new FormData();
      formData.append('file', file);

      toast.info('Se încarcă iconița...');
      const response = await api.post('/content/folders/upload-icon', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      setFolderFormData(prev => ({ ...prev, icon: response.data.url }));
      toast.success('Iconiță încărcată!');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Eroare la încărcarea iconiței');
      console.error(error);
    }
  };

  const handleDeleteFolder = async (folderId) => {
    if (!(await confirm({ message: 'Sigur dorești să ștergi acest folder? Conținutul va fi mutat în "Toate fișierele".', isDanger: true }))) return;
    try {
      await api.delete(`/content/folders/${folderId}`);
      toast.success('Folder șters!');
      if (selectedFolder?.id === folderId) {
        setSelectedFolder(null);
      }
      loadFolders();
      loadContent();
    } catch (error) {
      toast.error('Eroare la ștergerea folderului');
    }
  };

  const handleMoveToFolder = async (contentId, folderId) => {
    try {
      await api.patch(`/content/${contentId}/folder`, { folder_id: folderId });
      toast.success('Conținut mutat!');
      loadContent();
    } catch (error) {
      toast.error('Eroare la mutarea conținutului');
    }
  };

  const openFolderDialog = (folder = null) => {
    if (folder) {
      setEditingFolder(folder);
      setFolderFormData({
        name: folder.name,
        description: folder.description || '',
        color: folder.color,
        icon: folder.icon || 'folder'
      });
    } else {
      resetFolderForm();
    }
    setShowFolderDialog(true);
  };

  const resetFolderForm = () => {
    setFolderFormData({ name: '', description: '', color: '#6366f1', icon: 'folder' });
    setEditingFolder(null);
  };

  // 1. Filter by folder
  const folderFilteredContent = selectedFolder
    ? (selectedFolder.id === 'unassigned'
      ? content.filter(item => !item.folder_id)
      : content.filter(item => String(item.folder_id) === String(selectedFolder.id)))
    : content;

  // 2. Filter by brand
  const [selectedBrands, setSelectedBrands] = useState([]);

  const brandFilteredContent = selectedBrands.length === 0
    ? folderFilteredContent
    : folderFilteredContent.filter(item =>
      Array.isArray(item.brand)
        ? item.brand.some(b => selectedBrands.includes(b))
        : selectedBrands.includes(item.brand)
    );

  const toggleBrandFilter = (brandName) => {
    if (selectedBrands.includes(brandName)) {
      setSelectedBrands(selectedBrands.filter(b => b !== brandName));
    } else {
      setSelectedBrands([...selectedBrands, brandName]);
    }
    setCurrentPage(1);
  };


  // 3. Filter by type and search (for display)
  const typeFilteredContent = brandFilteredContent.filter(item => {
    // search filter
    if (searchQuery && !item.title.toLowerCase().includes(searchQuery.toLowerCase())) {
        return false;
    }
    // type filter
    if (item.type === 'image' && !showImages) return false;
    if (item.type === 'video' && !showVideos) return false;
    // For youtube/web, we can map them to video, or always show.
    if ((item.type === 'youtube' || item.type === 'web') && !showVideos) return false;
    
    return true;
  });

  // Sorting Logic
  const sortedContent = [...typeFilteredContent].sort((a, b) => {
    if (!sortConfig.key) return 0;

    let aVal = a[sortConfig.key];
    let bVal = b[sortConfig.key];

    // Handle string comparisons
    if (typeof aVal === 'string') {
      aVal = aVal.toLowerCase();
      bVal = bVal.toLowerCase();
    }

    if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  });

  const images = brandFilteredContent.filter(c => c.type === 'image');
  const videos = brandFilteredContent.filter(c => c.type === 'video');

  // Pagination Logic
  const totalPages = itemsPerPage === 'all' ? 1 : Math.ceil(sortedContent.length / itemsPerPage);
  const currentItems = itemsPerPage === 'all'
    ? sortedContent
    : sortedContent.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // Generate a thumbnail from a video file using canvas
  const generateVideoThumbnail = (videoFile) => {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;

      const url = URL.createObjectURL(videoFile);
      video.src = url;

      video.onloadeddata = () => {
        // Seek to 1 second or 10% of duration, whichever is less
        video.currentTime = Math.min(1, video.duration * 0.1);
      };

      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.min(video.videoWidth, 640);
          canvas.height = Math.round(canvas.width * (video.videoHeight / video.videoWidth));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => {
            URL.revokeObjectURL(url);
            resolve(blob);
          }, 'image/jpeg', 0.8);
        } catch (e) {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };

      video.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };

      // Timeout fallback
      setTimeout(() => {
        URL.revokeObjectURL(url);
        resolve(null);
      }, 10000);
    });
  };

  const getVideoDuration = (file) => {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      const objectUrl = URL.createObjectURL(file);
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.URL.revokeObjectURL(objectUrl);
        resolve(val);
      };
      const timer = setTimeout(() => done(10), 10000);
      video.onloadedmetadata = () => {
        done(Math.max(1, Math.ceil(video.duration || 10)));
      };
      video.onerror = () => {
        done(10);
      };
      video.src = objectUrl;
    });
  };

  const formatFileSize = (bytes) => {
    if (!bytes || isNaN(bytes) || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const formatEta = (seconds) => {
    if (!seconds || isNaN(seconds) || seconds <= 0) return 'câteva secunde';
    if (seconds < 5) return 'sub 5 secunde';
    if (seconds < 60) return `~${seconds} sec`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (secs === 0) return `~${mins} min`;
    return `~${mins}m ${secs}s`;
  };

  const formatSpeed = (bytesPerSec) => {
    if (!bytesPerSec || isNaN(bytesPerSec) || bytesPerSec < 1024) return 'Calculare...';
    if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  };

  const processIncomingFiles = (incomingFiles) => {
    const fileList = Array.from(incomingFiles || []);
    const allowedImageMime = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
    const allowedVideoMime = new Set(['video/mp4', 'video/webm']);
    const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
    const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

    const validFiles = [];
    for (const file of fileList) {
      const isImg = allowedImageMime.has(file.type) || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
      const isVid = allowedVideoMime.has(file.type) || /\.(mp4|webm)$/i.test(file.name);
      if (!isImg && !isVid) {
        continue;
      }
      if (isImg && file.size > MAX_IMAGE_BYTES) {
        toast.error(`Imaginea "${file.name}" depășește limita maximă de 20 MB.`);
        continue;
      }
      if (isVid && file.size > MAX_VIDEO_BYTES) {
        toast.error(`Clipul "${file.name}" depășește limita maximă de 100 MB.`);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      if (fileList.length > 0) {
        toast.error('Selectează doar imagini JPG, PNG, WEBP, GIF (max 20 MB) sau video MP4, WEBM (max 100 MB)');
      }
      return;
    }

    setSelectedFiles(prev => {
      const existing = Array.isArray(prev) ? prev : Array.from(prev || []);
      const existingKeys = new Set(existing.map(f => `${f.name}_${f.size}`));
      const newFiles = validFiles.filter(f => !existingKeys.has(`${f.name}_${f.size}`));

      if (newFiles.length < validFiles.length && existing.length > 0) {
        toast.info('Fișierele duplicate au fost omise');
      }

      const combined = [...existing, ...newFiles];

      if (combined.length > 0) {
        const first = combined[0];
        const isVid = allowedVideoMime.has(first.type) || /\.(mp4|webm)$/i.test(first.name);
        setFormData(f => ({
          ...f,
          type: isVid ? 'video' : 'image',
          title: combined.length === 1 ? (f.title || first.name) : f.title
        }));

        if (isVid) {
          getVideoDuration(first).then(duration => {
            if (duration && duration > 0) {
              setFormData(f => ({ ...f, duration: duration.toString() }));
            }
          });
        }
      }

      return combined;
    });
  };

  const handleRemoveFile = (indexToRemove) => {
    setSelectedFiles(prev => {
      const current = Array.isArray(prev) ? prev : Array.from(prev || []);
      const updated = current.filter((_, idx) => idx !== indexToRemove);
      if (updated.length === 1) {
        setFormData(p => ({ ...p, title: updated[0].name }));
      }
      return updated;
    });
  };

  const handleModalDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    modalDragCounter.current++;
    if (e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  };

  const handleModalDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isDragging) setIsDragging(true);
  };

  const handleModalDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    modalDragCounter.current--;
    if (modalDragCounter.current <= 0) {
      setIsDragging(false);
      modalDragCounter.current = 0;
    }
  };

  const handleModalDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    modalDragCounter.current = 0;
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processIncomingFiles(e.dataTransfer.files);
    }
  };

  // Window-level drag & drop for dropping files anywhere on Content page
  useEffect(() => {
    if (!isAdmin()) return;

    const handleWindowDragEnter = (e) => {
      if (showDialog) return;
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        pageDragCounter.current++;
        if (pageDragCounter.current === 1) {
          setIsPageDragging(true);
        }
      }
    };

    const handleWindowDragOver = (e) => {
      if (showDialog) return;
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleWindowDragLeave = (e) => {
      if (showDialog) return;
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        pageDragCounter.current--;
        if (pageDragCounter.current <= 0) {
          setIsPageDragging(false);
          pageDragCounter.current = 0;
        }
      }
    };

    const handleWindowDrop = (e) => {
      if (showDialog) return;
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        setIsPageDragging(false);
        pageDragCounter.current = 0;
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          processIncomingFiles(e.dataTransfer.files);
          setShowDialog(true);
        }
      }
    };

    window.addEventListener('dragenter', handleWindowDragEnter);
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('dragleave', handleWindowDragLeave);
    window.addEventListener('drop', handleWindowDrop);

    return () => {
      window.removeEventListener('dragenter', handleWindowDragEnter);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('dragleave', handleWindowDragLeave);
      window.removeEventListener('drop', handleWindowDrop);
    };
  }, [showDialog, selectedFolder, isAdmin]);

  const handleFileUpload = async (e) => {
    e.preventDefault();
    if (uploadMethod === 'file') {
      const filesArray = Array.from(selectedFiles || []);
      if (filesArray.length === 0) {
        toast.error('Selectează sau trage cel puțin un fișier');
        return;
      }

      setUploading(true);
      const totalFiles = filesArray.length;
      const totalBatchBytes = filesArray.reduce((acc, f) => acc + (f.size || 0), 0);
      let completedFilesBytes = 0;
      const batchStartTime = Date.now();
      let smoothedSpeed = 0;

      // Initialize progress
      setUploadProgress({
        currentFileIndex: 0,
        totalFiles,
        currentFileName: filesArray[0].name,
        currentFileSize: filesArray[0].size || 0,
        currentFileLoaded: 0,
        filePercent: 0,
        totalBatchBytes,
        totalLoadedBytes: 0,
        overallPercent: 0,
        speedBytesPerSec: 0,
        remainingSeconds: 0,
        remainingFiles: totalFiles,
        statusText: 'Pregătire încărcare...'
      });

      try {
        for (let i = 0; i < totalFiles; i++) {
          const file = filesArray[i];
          const isVid = file.type === 'video/mp4' || file.type === 'video/webm' || /\.(mp4|webm)$/i.test(file.name);
          const type = isVid ? 'video' : 'image';
          const remainingFilesCount = totalFiles - (i + 1);

          setUploadProgress(prev => ({
            ...prev,
            currentFileIndex: i,
            totalFiles,
            currentFileName: file.name,
            currentFileSize: file.size || 0,
            currentFileLoaded: 0,
            filePercent: 0,
            remainingFiles: remainingFilesCount,
            statusText: isVid ? 'Generare previzualizare video...' : 'Se pregătește...'
          }));

          const formDataToSend = new FormData();
          formDataToSend.append('files', file);

          const itemTitle = (totalFiles === 1 && formData.title) ? formData.title : file.name;
          formDataToSend.append('title', itemTitle);
          formDataToSend.append('type', type);
          formDataToSend.append('category', formData.category || 'other');

          if (type === 'video') {
            const dur = await getVideoDuration(file);
            formDataToSend.append('duration', dur);

            const thumbBlob = await generateVideoThumbnail(file);
            if (thumbBlob) {
              formDataToSend.append('thumbnail', thumbBlob, 'thumbnail.jpg');
            }
          } else {
            formDataToSend.append('duration', formData.duration || '10');
          }

          if (formData.folder_id && formData.folder_id !== 'none') {
            formDataToSend.append('folder_id', formData.folder_id);
          }
          if (formData.brand && Array.isArray(formData.brand) && formData.brand.length > 0) {
            formDataToSend.append('brand', formData.brand.join(','));
          }

          setUploadProgress(prev => ({
            ...prev,
            statusText: 'Se transferă fișierul...'
          }));

          await api.post('/content', formDataToSend, {
            headers: { 'Content-Type': 'multipart/form-data' },
            timeout: 600000,
            onUploadProgress: (progressEvent) => {
              const fileLoaded = progressEvent.loaded || 0;
              const fileTotal = progressEvent.total || file.size || 1;
              const filePercent = Math.min(100, Math.round((fileLoaded * 100) / fileTotal));

              const totalLoaded = completedFilesBytes + fileLoaded;
              const overallPercent = Math.min(99, Math.round((totalLoaded * 100) / Math.max(totalBatchBytes, 1)));

              const now = Date.now();
              const elapsedSec = (now - batchStartTime) / 1000;

              let currentSpeed = smoothedSpeed;
              if (elapsedSec > 0.3 && totalLoaded > 0) {
                const instantSpeed = totalLoaded / elapsedSec;
                currentSpeed = smoothedSpeed === 0 ? instantSpeed : (smoothedSpeed * 0.7 + instantSpeed * 0.3);
                smoothedSpeed = currentSpeed;
              }

              const remainingBytes = Math.max(0, totalBatchBytes - totalLoaded);
              const remainingSec = currentSpeed > 0 ? Math.ceil(remainingBytes / currentSpeed) : 0;

              setUploadProgress(prev => ({
                ...prev,
                currentFileIndex: i,
                totalFiles,
                currentFileName: file.name,
                currentFileSize: file.size || 0,
                currentFileLoaded: fileLoaded,
                filePercent,
                totalBatchBytes,
                totalLoadedBytes: totalLoaded,
                overallPercent,
                speedBytesPerSec: currentSpeed,
                remainingSeconds: remainingSec,
                remainingFiles: remainingFilesCount,
                statusText: filePercent >= 100 ? 'Procesare pe server...' : 'Se transferă...'
              }));
            }
          });

          completedFilesBytes += (file.size || 0);
        }

        setUploadProgress(prev => ({
          ...prev,
          overallPercent: 100,
          filePercent: 100,
          remainingFiles: 0,
          remainingSeconds: 0,
          statusText: 'Finalizat cu succes!'
        }));

        toast.success(totalFiles === 1 ? 'Conținut adăugat!' : `Toate cele ${totalFiles} fișiere au fost adăugate!`);
        setShowDialog(false);
        resetForm();
        loadContent();
        loadFolders();
        loadPlaylists();
      } catch (error) {
        console.error('Upload error:', error);
        toast.error(error.response?.data?.detail || 'Eroare la upload. Pentru fișiere foarte mari (>100MB), folosește "Link Extern"');
      } finally {
        setUploading(false);
      }
    } else {
      const cleanUrl = (formData.file_url || '').trim();
      const cleanTitle = (formData.title || '').trim();
      if (!isSafeHttpUrl(cleanUrl)) {
        toast.error('Introdu un URL valid care începe cu http:// sau https://');
        return;
      }
      if (!cleanTitle) {
        toast.error('Titlul conținutului extern este obligatoriu');
        return;
      }
      const parsedDuration = Math.max(1, parseInt(formData.duration, 10) || 10);
      const externalType = ['image', 'video', 'youtube', 'web'].includes(formData.type) ? formData.type : 'web';

      setUploading(true);
      try {
        await api.post('/content/external', {
          title: cleanTitle,
          type: externalType,
          source_type: 'url',
          file_url: cleanUrl,
          category: formData.category,
          duration: parsedDuration,
          folder_id: formData.folder_id === 'none' ? null : formData.folder_id,
          brand: Array.isArray(formData.brand) ? formData.brand : []
        });
        toast.success('Conținut extern adăugat!');
        setShowDialog(false);
        resetForm();
        loadContent();
        loadFolders();
        loadPlaylists();
      } catch (error) {
        console.error('Upload error:', error);
        toast.error(error.response?.data?.detail || 'Eroare la adăugarea link-ului extern');
      } finally {
        setUploading(false);
      }
    }
  };

  const handleDelete = async (item) => {
    setItemToDelete(item);
    setUsageInfo({ screens: [], playlists: [] });
    setIsCheckingUsage(true);
    setShowDeleteConfirm(true);
    setForceDeleteConfirm(false);

    try {
      const response = await api.get(`/content/${item.id}/usage`);
      setUsageInfo(response.data);
    } catch (error) {
      console.error('Eroare la verificarea utilizării:', error);
    } finally {
      setIsCheckingUsage(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/content/${itemToDelete.id}`);
      toast.success('Conținut șters!');
      setShowDeleteConfirm(false);
      setItemToDelete(null);
      loadContent();
      loadFolders();
      loadPlaylists();
    } catch (error) {
      toast.error('Eroare la ștergere');
    } finally {
      setIsDeleting(false);
    }
  };

  const resetForm = (targetFolderId = selectedFolder?.id || 'none') => {
    setFormData({
      title: '',
      type: 'image',
      category: 'other',
      duration: '10',
      file_url: '',
      folder_id: targetFolderId,
      brand: []
    });
    setUploadMethod('file');
    setSelectedFiles([]);
    setIsDragging(false);
    modalDragCounter.current = 0;
    setUploadProgress({
      currentFileIndex: 0,
      totalFiles: 0,
      currentFileName: '',
      currentFileSize: 0,
      currentFileLoaded: 0,
      filePercent: 0,
      totalBatchBytes: 0,
      totalLoadedBytes: 0,
      overallPercent: 0,
      speedBytesPerSec: 0,
      remainingSeconds: 0,
      remainingFiles: 0,
      statusText: ''
    });
  };

  const openUploadDialogWithFolder = (folder) => {
    resetForm(folder?.id || 'none');
    setSelectedFolder(folder);
    setShowDialog(true);
  };

  const handlePreview = (item) => {
    setPreviewItem(item);
    setShowPreview(true);
  };

  const handleRenameContent = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    try {
      // 1. Update Title if changed
      if (newTitle !== renamingItem.title) {
        await api.patch(`/content/${renamingItem.id}/title`, { title: newTitle });
      }

      // 2. Update Brands
      await api.patch(`/content/${renamingItem.id}/brand`, { brand: editBrands });

      toast.success('Conținut actualizat!');
      setShowRenameDialog(false);
      loadContent();
    } catch (error) {
      toast.error('Eroare la actualizare');
    }
  };
  const handleAssignToScreen = async (contentId, screenId) => {
    // Check if we are dragging a selection (multi-select)
    // If contentId matches one of the selected items, and we have multiple selected
    if (selectedItems.has(contentId) && selectedItems.size > 1) {
      // Open Slideshow Dialog
      setPendingSlideshowScreen(screenId);
      setShowSlideshowDialog(true);
      return;
    }

    // Sigle item assignment
    try {
      await api.post('/screen-zones', {
        screen_id: screenId,
        zone_id: 'zone1',
        content_type: 'single_content',
        content_id: contentId
      });
      toast.success('Conținut asignat ecranului!');
      loadScreens(); // REFRESH UI
    } catch (error) {
      toast.error('Eroare la asignarea conținutului');
    }
  };

  const handleCreateSlideshow = async (config) => {
    if (!pendingSlideshowScreen || selectedItems.size === 0) return;

    try {
      // 1. Create Playlist
      const playlistResponse = await api.post('/playlists', {
        name: `Slideshow Screen ${pendingSlideshowScreen} - ${new Date().toLocaleTimeString()}`,
        items: Array.from(selectedItems).map(id => {
          const contentItem = content.find(c => c.id === id);
          return {
            content_id: id,
            duration: (contentItem && contentItem.type === 'video') ? contentItem.duration : config.duration,
            transition: config.transition // Backend might need schema update for this if not in JSONB
          };
        }),
        autoplay: true,
        loop: true
      });

      const playlistId = playlistResponse.data.id;

      // 2. Assign Playlist to Screen
      await api.post('/screen-zones', {
        screen_id: pendingSlideshowScreen,
        zone_id: 'zone1',
        content_type: 'playlist',
        playlist_id: playlistId
      });

      toast.success('Slideshow creat și asignat!');
      loadScreens(); // REFRESH UI
      setSelectedItems(new Set()); // Clear selection
    } catch (error) {
      console.error('Slideshow creation failed:', error);
      toast.error('Eroare la crearea slideshow-ului');
    } finally {
      setPendingSlideshowScreen(null);
    }
  };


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

  const toggleSelectAll = (items) => {
    if (selectedItems.size === items.length) {
      setSelectedItems(new Set());
    } else {
      setSelectedItems(new Set(items.map(i => i.id)));
    }
  };

  const toggleSelectItem = (id) => {
    const newSelected = new Set(selectedItems);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedItems(newSelected);
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedItems);
    if (ids.length === 0) return;

    try {
      const usageResults = await Promise.all(
        ids.map(id => api.get(`/content/${id}/usage`).catch(() => ({ data: { screens: [], playlists: [] } })))
      );
      const usedScreens = new Set();
      const usedPlaylists = new Set();
      usageResults.forEach(res => {
        (res.data?.screens || []).forEach(s => s?.name && usedScreens.add(s.name));
        (res.data?.playlists || []).forEach(p => p?.name && usedPlaylists.add(p.name));
      });

      const hasLiveUsage = usedScreens.size > 0 || usedPlaylists.size > 0;
      const msg = hasLiveUsage
        ? `Atenție: din cele ${ids.length} elemente selectate, unele rulează activ (Ecrane: ${Array.from(usedScreens).join(', ') || '-'}; Playlist-uri: ${Array.from(usedPlaylists).join(', ') || '-'}). Dorești să le scoți din difuzare și să le ștergi definitiv?`
        : `Sigur dorești să ștergi ${ids.length} elemente?`;

      if (!(await confirm({ message: msg, isDanger: true }))) return;

      await Promise.all(ids.map(id => api.delete(`/content/${id}`)));
      toast.success(`${ids.length} elemente șterse!`);
      setSelectedItems(new Set());
      loadContent();
      loadFolders();
      loadPlaylists();
    } catch (error) {
      console.error('Bulk delete error', error);
      toast.error('Eroare la ștergerea multiplă');
    }
  };

  const handleBulkMoveToFolder = async (folderId) => {
    try {
      // 1. Verificăm dacă fișierele sunt în playlist sau pe ecran
      const usagePromises = Array.from(selectedItems).map(id => api.get(`/content/${id}/usage`));
      const usageResults = await Promise.all(usagePromises);
      
      const isUsed = usageResults.some(res => res.data.playlists.length > 0 || res.data.screens.length > 0);
      
      if (isUsed) {
        toast.error('Unele fișiere sunt folosite în playlist-uri sau ecrane! Nu le poți muta până nu le scoți din playlist.', { autoClose: 5000 });
        return;
      }

      // 2. Efectuăm mutarea dacă nu sunt în use
      const movePromises = Array.from(selectedItems).map(id =>
        api.patch(`/content/${id}/folder`, { folder_id: folderId })
      );
      await Promise.all(movePromises);

      toast.success(`${selectedItems.size} elemente mutate!`);
      setSelectedItems(new Set());
      loadContent();
    } catch (error) {
      console.error('Bulk move error', error);
      toast.error('Eroare la mutarea multiplă');
    }
  };

  // Map content usage in playlists
  const getPlaylistsForContent = (contentId) => {
    return playlists.filter(p => {
      if (!p.items) return false;
      try {
        const items = typeof p.items === 'string' ? JSON.parse(p.items) : p.items;
        return Array.isArray(items) && items.some(item => item.content_id === contentId);
      } catch {
        return false;
      }
    });
  };

  const renderView = (items) => {
    if (items.length === 0) {
      return (
        <div className="glass-card p-12 text-center" data-testid="no-content">
          <FileImage className="w-16 h-16 text-slate-300 mx-auto mb-4" />
          <p className="text-slate-500 dark:text-slate-400 font-medium">Niciun fișier găsit aici.</p>
          <p className="text-sm text-slate-400 mt-1">Încarcă un fișier nou sau alege alt folder.</p>
        </div>
      );
    }

    if (viewMode === 'list') {
      return (
        <div className="overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-slate-200/60 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/70">
                  <th className="px-2.5 py-3 text-left w-9">
                    <input
                      type="checkbox"
                      aria-label="Selectează toate fișierele de pe pagină"
                      checked={selectedItems.size === items.length && items.length > 0}
                      onChange={() => toggleSelectAll(items)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500 cursor-pointer"
                    />
                  </th>
                  <th className="px-2.5 py-3 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider w-16">Preview</th>
                  <th
                    className="px-2.5 py-3 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer hover:text-brand-600 transition-colors"
                    onClick={() => requestSort('title')}
                  >
                    <div className="flex items-center gap-1">
                      Titlu
                      {sortConfig.key === 'title' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </div>
                  </th>
                  <th className="px-2.5 py-3 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider hidden sm:table-cell w-14">Brand</th>
                  <th
                    className="px-2.5 py-3 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer hover:text-brand-600 transition-colors hidden md:table-cell w-20 whitespace-nowrap"
                    onClick={() => requestSort('type')}
                  >
                    <div className="flex items-center gap-1">
                      Tip
                      {sortConfig.key === 'type' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </div>
                  </th>
                  <th
                    className="px-2.5 py-3 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer hover:text-brand-600 transition-colors hidden sm:table-cell w-20 whitespace-nowrap"
                    onClick={() => requestSort('file_size')}
                  >
                    <div className="flex items-center gap-1">
                      Dim.
                      {sortConfig.key === 'file_size' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </div>
                  </th>
                  <th
                    className="px-2.5 py-3 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer hover:text-brand-600 transition-colors hidden md:table-cell w-24 whitespace-nowrap"
                    onClick={() => requestSort('created_at')}
                  >
                    <div className="flex items-center gap-1">
                      Dată
                      {sortConfig.key === 'created_at' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </div>
                  </th>
                  <th className="px-2.5 py-3 text-right text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider w-28 whitespace-nowrap">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className={`group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${selectedItems.has(item.id) ? 'bg-brand-50/40 dark:bg-brand-950/30' : ''} cursor-move active:opacity-50`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('contentId', item.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                  >
                    <td className="px-2.5 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Selectează ${item.title}`}
                        className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                        checked={selectedItems.has(item.id)}
                        onChange={() => toggleSelectItem(item.id)}
                      />
                    </td>
                    <td className="px-2.5 py-3 w-16">
                      <ContentHoverPreview
                        item={item}
                        videoAutoplay={videoAutoplay}
                        onClick={() => handlePreview(item)}
                      />
                    </td>
                    <td className="px-2.5 py-3 min-w-[120px]">
                      <button
                        type="button"
                        className="text-left text-sm font-semibold text-slate-800 dark:text-slate-200 cursor-pointer hover:text-brand-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-md leading-snug line-clamp-2"
                        onClick={() => handlePreview(item)}
                        title="Click pentru previzualizare fișier"
                      >
                        {item.title}
                      </button>
                      {(() => {
                        const itemPlaylists = getPlaylistsForContent(item.id);
                        if (itemPlaylists.length > 0) {
                          return (
                            <div className="mt-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.location.href = `/playlists?edit=${itemPlaylists[0].id}`;
                                }}
                                title={`Folosit în ${itemPlaylists.length} playlist(uri). Click pentru a edita.`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 hover:bg-brand-100 dark:hover:bg-brand-900/70 text-brand-600 dark:text-brand-300 border border-brand-200 dark:border-brand-800/70 text-[10px] font-bold uppercase transition-colors shadow-sm"
                              >
                                <ListIcon className="w-3 h-3" />
                                Playlist ({itemPlaylists.length})
                              </button>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </td>
                    <td className="px-2.5 py-3 hidden sm:table-cell">
                      <div className="flex items-center gap-1">
                        <div className="flex -space-x-2 overflow-hidden">
                          {Array.isArray(item.brand) && item.brand.slice(0, 3).map((brandName, idx) => (
                            getBrandLogo(brandName) && (
                              <div
                                key={idx}
                                className="w-7 h-7 rounded-full bg-white dark:bg-slate-900 overflow-hidden shrink-0 shadow-sm border border-slate-200/80 dark:border-slate-700 p-0.5"
                                title={brandName}
                              >
                                <img src={getBrandLogo(brandName)} className="w-full h-full object-contain" alt={brandName} />
                              </div>
                            )
                          ))}
                          {Array.isArray(item.brand) && item.brand.length > 3 && (
                            <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-500 dark:text-slate-400 shadow-sm">
                              +{item.brand.length - 3}
                            </div>
                          )}
                        </div>
                        {Array.isArray(item.brand) && item.brand.length > 0 && !item.brand.some(b => getBrandLogo(b)) && (
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 italic truncate max-w-[70px]">{item.brand.join(', ')}</span>
                        )}
                        {(!Array.isArray(item.brand) || item.brand.length === 0) && (
                          <span className="text-[10px] text-slate-300 dark:text-slate-600 italic">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 hidden md:table-cell whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {item.type === 'image' && <FileImage className="w-3.5 h-3.5 text-brand-500" />}
                        {item.type === 'video' && <Film className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />}
                        {item.type === 'youtube' && <Film className="w-3.5 h-3.5 text-brand-600" />}
                        {item.type === 'web' && <LayoutGrid className="w-3.5 h-3.5 text-brand-600" />}
                        <span className={`text-xs font-medium capitalize ${item.type === 'youtube' ? 'text-brand-600' :
                          item.type === 'web' ? 'text-brand-600' : 'text-slate-600 dark:text-slate-400'
                          }`}>
                          {item.type}
                        </span>
                      </div>
                    </td>
                    <td className="px-2.5 py-3 text-slate-600 dark:text-slate-400 text-xs sm:text-sm tabular-nums whitespace-nowrap hidden sm:table-cell">
                      {item.file_size ? `${(item.file_size / 1024 / 1024).toFixed(1)} MB` : '-'}
                    </td>
                    <td className="px-2.5 py-3 hidden md:table-cell whitespace-nowrap">
                      <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 tabular-nums">
                        {item.created_at ? new Date(item.created_at).toLocaleDateString('ro-RO') : '-'}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate max-w-[96px]">
                        {item.created_by_name || 'System'}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9 md:h-8 md:w-8 hover:bg-brand-50 dark:hover:bg-brand-950/40 text-slate-500 hover:text-brand-600 rounded-full transition-colors"
                          onClick={() => handlePreview(item)}
                          title="Previzualizează (Foto/Video)"
                          aria-label={`Previzualizează ${item.title}`}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        {isAdmin() && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 md:h-8 md:w-8 hover:bg-brand-50 dark:hover:bg-brand-950/40 rounded-full transition-colors"
                              title="Editează titlu / brand"
                              aria-label={`Editează ${item.title}`}
                              onClick={() => {
                                setRenamingItem(item);
                                setNewTitle(item.title);
                                setEditBrands(Array.isArray(item.brand) ? item.brand : []);
                                setShowRenameDialog(true);
                              }}
                            >
                              <Edit2 className="w-4 h-4 text-brand-500" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 md:h-8 md:w-8 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-full group/d"
                              title="Șterge fișierul"
                              aria-label={`Șterge ${item.title}`}
                              onClick={() => handleDelete(item)}
                            >
                              <Trash2 className="h-4 w-4 text-slate-500 group-hover/d:text-rose-600 transition-colors" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
        {items.map((item) => (
          <div
            key={item.id}
            className={`glass-card rounded-3xl p-4 sm:p-5 flex flex-col group transition-all duration-300 ${selectedItems.has(item.id) ? 'ring-2 ring-brand-500 shadow-lg' : 'hover:shadow-md'}`}
            data-testid={`content-card-${item.id}`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('contentId', item.id);
            }}
            onClick={(e) => {
              // Toggle selection on card click if not clicking a button
              if (!e.target.closest('button') && !e.target.closest('input')) {
                toggleSelectItem(item.id);
              }
            }}
          >
            {/* Header: Brand & Title */}
            <div className="flex items-start justify-between mb-4">
              <div className="flex flex-col min-w-0">
                <div className="flex -space-x-1 overflow-hidden mb-1.5 h-6 items-center">
                  {Array.isArray(item.brand) && item.brand.map((brandName, idx) => (
                    getBrandLogo(brandName) ? (
                      <div
                        key={idx}
                        className="w-7 h-7 rounded-full bg-white dark:bg-slate-900 overflow-hidden shrink-0 shadow-sm border border-slate-200/80 dark:border-slate-700 p-1 z-10"
                        title={brandName}
                      >
                        <img src={getBrandLogo(brandName)} className="w-full h-full object-contain" alt={brandName} />
                      </div>
                    ) : (
                      <span key={idx} className="text-[10px] font-black text-brand-600 uppercase tracking-widest mr-2 underline decoration-2 decoration-brand-200 underline-offset-4">
                        {brandName}
                      </span>
                    )
                  ))}
                  {Array.isArray(item.brand) && item.brand.length === 0 && (
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Fără Brand</span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-200 leading-tight truncate pr-2" title={item.title}>
                  {item.title}
                </h3>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <input
                  type="checkbox"
                  aria-label={`Selectează ${item.title}`}
                  className="w-5 h-5 rounded-md border-slate-300 text-brand-600 focus:ring-brand-500 shadow-sm cursor-pointer mt-0.5"
                  checked={selectedItems.has(item.id)}
                  onChange={(e) => {
                    e.stopPropagation();
                    toggleSelectItem(item.id);
                  }}
                />
              </div>
            </div>

            {/* Media Area - Aspect Video (siblings prevent invalid nested button) */}
            <div className="relative w-full aspect-video mb-4">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handlePreview(item); }}
                aria-label={`Previzualizează ${item.title}`}
                className="relative w-full h-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-inner group-inner cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 block"
              >
                {item.type === 'youtube' ? (
                  <div className="w-full h-full bg-brand-900 flex items-center justify-center">
                    <Film className="w-16 h-16 text-white/80" />
                    <div className="absolute top-3 right-3 z-20 bg-brand-600 text-white text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-widest shadow-sm">YOUTUBE</div>
                  </div>
                ) : item.type === 'web' ? (
                  <div className="w-full h-full bg-brand-900 flex items-center justify-center">
                    <LayoutGrid className="w-16 h-16 text-white/80" />
                    <div className="absolute top-3 right-3 z-20 bg-brand-600 text-white text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-widest shadow-sm">WEB</div>
                  </div>
                ) : item.type === 'image' ? (
                  <>
                    <img
                      src={getFileUrl(item.file_url)}
                      alt={item.title}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute top-3 right-3 z-20 flex flex-col gap-1 items-end">
                      <div className="bg-slate-900/65 backdrop-blur-sm text-white text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-widest border border-white/15 tabular-nums">
                        {item.duration}s
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {item.thumbnail_url ? (
                      <img
                        src={getFileUrl(item.thumbnail_url)}
                        alt={item.title}
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full bg-slate-900 flex items-center justify-center">
                        <Film className="w-12 h-12 text-slate-500 dark:text-slate-400" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                      <div className="bg-white/20 dark:bg-slate-900/20 backdrop-blur-sm rounded-full p-3 border border-white/30 group-hover:scale-110 transition-transform">
                        <Film className="w-6 h-6 text-white" />
                      </div>
                    </div>
                    <div className="absolute top-2.5 right-2.5 z-20 bg-brand-600/90 text-white text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider shadow-sm">
                      VIDEO
                    </div>
                    <div className="absolute bottom-2.5 left-2.5 z-20 bg-black/60 backdrop-blur-sm text-white text-[10px] px-2 py-0.5 rounded-full font-medium tabular-nums">
                      {item.duration}s
                    </div>
                  </>
                )}

                {/* Hover Overlay with Preview Icon */}
                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity z-20 pointer-events-none">
                  <div className="bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/20 text-white shadow-xl flex items-center gap-1.5 transform group-hover:scale-105 transition-transform">
                    <Eye className="w-4 h-4 text-brand-400" />
                    <span className="text-xs font-bold">Mărește</span>
                  </div>
                </div>
              </button>

              {/* Playlist Badge overlay for Grid View (sibling outside preview button) */}
              {(() => {
                const itemPlaylists = getPlaylistsForContent(item.id);
                if (itemPlaylists.length > 0) {
                  return (
                    <div className="absolute top-2.5 left-2.5 z-30">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.location.href = `/playlists?edit=${itemPlaylists[0].id}`;
                        }}
                        title={`Folosit în ${itemPlaylists.length} playlist(uri). Click pentru a edita.`}
                        className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-600/90 hover:bg-brand-500 backdrop-blur-md text-white text-[9px] font-bold uppercase tracking-wider shadow-lg border border-white/20 transition-all"
                      >
                        <ListIcon className="w-3 h-3" />
                        Playlist
                      </button>
                    </div>
                  );
                }
                return null;
              })()}
            </div>

            {/* Metadata Section */}
            <div className="flex-1 space-y-2.5 mb-4">
              <div className="flex items-center justify-between px-3 py-2.5 bg-slate-50/70 dark:bg-slate-800/50 rounded-2xl border border-slate-200/70 dark:border-slate-700/70">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shrink-0">
                    {item.type === 'video' || item.type === 'youtube' ? <Film className="w-4 h-4 text-slate-500" /> : <FileImage className="w-4 h-4 text-slate-500" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider truncate">{item.category || 'Conținut'}</p>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200 capitalize">{item.type}</p>
                  </div>
                </div>
                <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300 font-semibold bg-white dark:bg-slate-900 px-2.5 py-1 rounded-full border border-slate-200/70 dark:border-slate-700 shrink-0">
                  {((Number(item.file_size) || 0) / 1024 / 1024).toFixed(1)} MB
                </span>
              </div>
            </div>

            {/* Footer Actions (icon-only rounded pills) */}
            <div className="flex items-center justify-end gap-2 mt-auto">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handlePreview(item); }}
                aria-label={`Previzualizează ${item.title}`}
                title="Previzualizează"
                className="w-11 h-11 md:w-10 md:h-10 flex items-center justify-center bg-brand-600 text-white hover:bg-brand-700 rounded-full transition-colors shadow-sm shrink-0"
              >
                <Eye className="w-4 h-4" />
              </button>

              {isAdmin() && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingItem(item);
                      setNewTitle(item.title);
                      setEditBrands(Array.isArray(item.brand) ? item.brand : []);
                      setShowRenameDialog(true);
                    }}
                    className="w-11 h-11 md:w-10 md:h-10 flex items-center justify-center bg-slate-100/80 dark:bg-slate-800/80 hover:bg-brand-50 dark:hover:bg-brand-950/50 rounded-full transition-colors text-slate-600 dark:text-slate-300 hover:text-brand-600 border border-slate-200/60 dark:border-slate-700 shrink-0"
                    title="Editează titlu / brand"
                    aria-label={`Editează ${item.title}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(item);
                    }}
                    className="w-11 h-11 md:w-10 md:h-10 flex items-center justify-center bg-slate-100/80 dark:bg-slate-800/80 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-full transition-colors text-slate-600 dark:text-slate-300 hover:text-rose-600 border border-slate-200/60 dark:border-slate-700 group/del shrink-0"
                    title="Șterge fișierul"
                    aria-label={`Șterge ${item.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="animate-in" data-testid="content-page">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mb-0.5 tracking-tight">Bibliotecă Conținut</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">Gestionează imagini, video-uri și linkuri externe</p>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            {/* View Mode Switcher */}
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-1 rounded-full flex border border-slate-200/80 dark:border-slate-700 shadow-sm">
              <button
                type="button"
                aria-label="Vedere Grid"
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded-full transition-colors ${viewMode === 'grid' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}
                title="Grid"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Vedere Listă"
                onClick={() => setViewMode('list')}
                className={`p-2 rounded-full transition-colors ${viewMode === 'list' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}
                title="Listă"
              >
                <ListIcon className="w-4 h-4" />
              </button>
            </div>

            {isAdmin() && (
              <Button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowDialog(true);
                }}
                className="btn-primary px-5 py-2 rounded-full text-sm font-semibold shadow-md hover:shadow-lg transition-all min-h-[44px] md:min-h-[40px]"
              >
                <Plus className="w-4 h-4 mr-2" />
                Adaugă conținut
              </Button>
            )}
          </div>
        </div>

        {isAdmin() && selectedItems.size > 0 && (
          <div className="mb-5 bg-gradient-to-r from-brand-600 to-rose-600 text-white px-4 sm:px-6 py-3.5 rounded-3xl shadow-lg flex flex-wrap items-center gap-3 animate-in slide-in-from-top-4">
            <span className="font-semibold text-base sm:text-lg tabular-nums">{selectedItems.size} selectate</span>
            <div className="hidden sm:block h-6 w-px bg-white/30" />

            {/* Move to Folder Dropdown */}
            <Select onValueChange={(value) => handleBulkMoveToFolder(value === 'none' ? null : value)}>
              <SelectTrigger className="w-48 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-none shadow-sm font-medium rounded-full hover:bg-slate-50 dark:hover:bg-slate-800">
                <SelectValue placeholder="Mută în folder..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Root (Niciun folder)</SelectItem>
                {folders.map(folder => (
                  <SelectItem key={folder.id} value={folder.id}>
                    <div className="flex items-center gap-2">
                      <Folder className="w-4 h-4" style={{ color: (folder.color === '#ef4444' || folder.color === '#dc2626') ? 'var(--brand-500)' : folder.color }} />
                      {folder.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={handleBulkDelete}
                title="Șterge elementele selectate"
                aria-label="Șterge elementele selectate"
                className="bg-white dark:bg-slate-900 text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 w-10 h-10 rounded-full flex items-center justify-center transition-colors shadow-sm"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedItems(new Set())}
                className="text-white hover:underline text-sm font-medium px-3 py-2 rounded-full hover:bg-white/15 transition-colors"
              >
                Anulează
              </button>
            </div>
          </div>
        )}


        {/* Folder Dialog */}
        <FolderDialog
          showFolderDialog={showFolderDialog}
          setShowFolderDialog={setShowFolderDialog}
          editingFolder={editingFolder}
          folderFormData={folderFormData}
          setFolderFormData={setFolderFormData}
          handleCreateFolder={handleCreateFolder}
          handleUpdateFolder={handleUpdateFolder}
          handleIconUpload={handleIconUpload}
        />

        {/* Header Row: Floating Unboxed Filter Bar (Search + Switches + Brand Logo Pills, uniform h-11 md:h-10 height) */}
        <div className="flex flex-wrap items-center gap-3 mb-4 bg-transparent">
          <div className="w-full sm:w-64 lg:w-72 shrink-0">
             <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none z-10" />
                <Input
                  placeholder="Caută fișiere..."
                  aria-label="Caută fișiere"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-10 pr-20 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-slate-200/80 dark:border-slate-700 rounded-full h-11 md:h-10 text-base md:text-sm w-full shadow-sm"
                />
                {searchQuery.trim().length > 0 && (
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 h-6 px-2.5 rounded-full text-xs font-semibold tabular-nums bg-brand-100 dark:bg-brand-950/70 text-brand-700 dark:text-brand-300 flex items-center z-10">
                    {typeFilteredContent.length}
                  </span>
                )}
             </div>
          </div>

          <div
            data-testid="content-type-filters"
            className="h-11 md:h-10 max-w-full flex items-center gap-2.5 sm:gap-3.5 px-3 sm:px-4 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-700 rounded-full shadow-sm overflow-x-auto scrollbar-hide shrink-0"
          >
            <label className="flex items-center gap-2 border-r border-slate-200 dark:border-slate-700 pr-2.5 sm:pr-3.5 cursor-pointer select-none shrink-0">
              <Switch
                aria-label="Afișează imagini"
                checked={showImages}
                onCheckedChange={setShowImages}
                className="data-[state=checked]:bg-brand-500"
              />
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">Imagini</span>
            </label>
            <label className="flex items-center gap-2 border-r border-slate-200 dark:border-slate-700 pr-2.5 sm:pr-3.5 cursor-pointer select-none shrink-0">
              <Switch
                aria-label="Afișează video"
                checked={showVideos}
                onCheckedChange={setShowVideos}
                className="data-[state=checked]:bg-brand-500"
              />
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">Video</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none shrink-0">
              <Switch
                aria-label="Autoplay previzualizare video"
                checked={videoAutoplay}
                onCheckedChange={setVideoAutoplay}
                className="data-[state=checked]:bg-brand-500"
              />
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">Autoplay</span>
            </label>
          </div>

          {brands.length > 0 && (
            <div className="flex items-center gap-2 flex-1 min-w-[200px] overflow-x-auto py-2 px-1 scrollbar-hide">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0">Brand:</span>
              {brands.map(brand => {
                const count = folderFilteredContent.filter(item =>
                  Array.isArray(item.brand)
                    ? item.brand.includes(brand.name)
                    : item.brand === brand.name
                ).length;
                const isSelectedBrand = selectedBrands.includes(brand.name);

                return (
                  <button
                    key={brand.id}
                    type="button"
                    data-testid={`brand-filter-${brand.id}`}
                    aria-label={`Filtrează după ${brand.name} (${count})`}
                    onClick={() => toggleBrandFilter(brand.name)}
                    title={`${brand.name} (${count})`}
                    className={`relative w-11 h-11 md:w-10 md:h-10 p-1.5 rounded-full border flex items-center justify-center transition-all shrink-0 shadow-sm ${isSelectedBrand
                      ? 'bg-brand-50 dark:bg-brand-950/60 border-brand-500 ring-2 ring-brand-500/25'
                      : 'bg-white/85 dark:bg-slate-900/85 border-slate-200/80 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300'
                      }`}
                  >
                    {brand.logo_url ? (
                      <img src={brand.logo_url} alt={brand.name} className="w-full h-full object-contain rounded-full" />
                    ) : (
                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        {brand.name?.substring(0, 2).toUpperCase()}
                      </span>
                    )}
                    {isSelectedBrand && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-brand-600 text-white text-[9px] font-bold tabular-nums flex items-center justify-center border border-white shadow-sm">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
              {selectedBrands.length > 0 && (
                <button
                  type="button"
                  aria-label="Resetează filtre brand"
                  onClick={() => setSelectedBrands([])}
                  className="h-11 md:h-10 px-3.5 text-xs font-semibold text-slate-500 hover:text-rose-600 bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-700 rounded-full transition-colors shrink-0 shadow-sm"
                >
                  Resetează
                </button>
              )}
            </div>
          )}

          {/* Add Content Dialog */}
          {isAdmin() && (
            <Dialog open={showDialog} onOpenChange={(open) => {
              if (uploading) return;
              setShowDialog(open);
              if (!open) resetForm();
            }}>
              <DialogContent
                className="glass-panel max-w-xl max-h-[90vh] overflow-y-auto"
                onPointerDownOutside={(e) => { if (uploading) e.preventDefault(); }}
                onEscapeKeyDown={(e) => { if (uploading) e.preventDefault(); }}
              >
                <DialogHeader>
                  <DialogTitle>Adaugă conținut nou</DialogTitle>
                </DialogHeader>
                    <form onSubmit={handleFileUpload} className="space-y-4">
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold">Folder Destinație</Label>
                        <Select
                          disabled={uploading}
                          value={formData.folder_id || 'none'}
                          onValueChange={(val) => setFormData({ ...formData, folder_id: val })}
                        >
                          <SelectTrigger className="w-full bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700">
                            <SelectValue placeholder="Selectează folder" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Root (Toate fișierele)</SelectItem>
                            {folders.map(folder => (
                              <SelectItem key={folder.id} value={folder.id}>
                                <div className="flex items-center gap-2">
                                  {folder.icon && (folder.icon.startsWith('http') || folder.icon.startsWith('/') || folder.icon.startsWith('data:')) ? (
                                    <div className="w-4 h-4 rounded-sm overflow-hidden shrink-0">
                                      <img src={folder.icon} className="w-full h-full object-cover" alt="" />
                                    </div>
                                  ) : (
                                    <Folder className="w-4 h-4" style={{ color: (folder.color === '#ef4444' || folder.color === '#dc2626') ? 'var(--brand-500)' : folder.color }} fill={(folder.color === '#ef4444' || folder.color === '#dc2626') ? 'var(--brand-500)' : folder.color} />
                                  )}
                                  {folder.name}
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-sm font-semibold">Branduri (Clienți)</Label>
                        <div className="flex flex-wrap gap-2 p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl max-h-36 overflow-y-auto">
                          {brands.length === 0 ? (
                            <p className="text-xs text-slate-400 italic">Niciun brand creat încă.</p>
                          ) : (
                            brands.map(brand => (
                              <label
                                key={brand.id}
                                className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border cursor-pointer transition-all ${uploading ? 'opacity-50 pointer-events-none' : ''} ${formData.brand?.includes(brand.name)
                                  ? 'bg-brand-50 border-brand-200 text-brand-700 shadow-sm'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:border-slate-600'
                                  }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={uploading}
                                  className="hidden"
                                  checked={formData.brand?.includes(brand.name)}
                                  onChange={() => {
                                    const currentBrands = formData.brand || [];
                                    const newBrands = currentBrands.includes(brand.name)
                                      ? currentBrands.filter(b => b !== brand.name)
                                      : [...currentBrands, brand.name];
                                    setFormData({ ...formData, brand: newBrands });
                                  }}
                                />
                                {brand.logo_url && (
                                  <div className="w-4 h-4 rounded-sm overflow-hidden shrink-0 border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                                    <img src={brand.logo_url} className="w-full h-full object-contain" alt="" />
                                  </div>
                                )}
                                <span className="text-xs font-medium">{brand.name}</span>
                              </label>
                            ))
                          )}
                        </div>
                        {formData.brand?.length > 0 && (
                          <p className="text-[10px] text-slate-400">
                            {formData.brand.length} branduri selectate
                          </p>
                        )}
                      </div>

                      <Tabs value={uploadMethod} onValueChange={(val) => { if (!uploading) setUploadMethod(val); }}>
                        <TabsList className="grid w-full grid-cols-2">
                          <TabsTrigger value="file" disabled={uploading}>Upload Fișiere</TabsTrigger>
                          <TabsTrigger value="external" disabled={uploading}>Link Extern</TabsTrigger>
                        </TabsList>

                        <TabsContent value="file" className="space-y-4 mt-4">
                          <div>
                            <Label className="text-base font-semibold">Selectează sau trage fișiere</Label>
                            
                            {/* Interactive Drag & Drop Area */}
                            <div
                              onDragEnter={handleModalDragEnter}
                              onDragOver={handleModalDragOver}
                              onDragLeave={handleModalDragLeave}
                              onDrop={handleModalDrop}
                              onClick={() => !uploading && fileInputRef.current?.click()}
                              className={`mt-2 border-2 border-dashed rounded-2xl p-6 transition-all text-center cursor-pointer select-none relative overflow-hidden ${
                                isDragging
                                  ? 'border-brand-500 bg-brand-100/70 dark:bg-brand-950/60 ring-4 ring-brand-400/40 scale-[1.01]'
                                  : 'border-brand-300/80 dark:border-brand-700/60 bg-gradient-to-br from-brand-50/50 via-white to-brand-50/30 dark:from-slate-800/80 dark:via-slate-800/50 dark:to-slate-900/80 hover:from-brand-50/80 hover:to-brand-50/60 hover:border-brand-400 shadow-xs hover:shadow-sm'
                              } ${uploading ? 'pointer-events-none opacity-60' : ''}`}
                            >
                              <div className="flex flex-col items-center">
                                <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-3 transition-transform ${
                                  isDragging ? 'bg-brand-500 text-white scale-110 shadow-lg animate-bounce' : 'bg-brand-100 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400'
                                }`}>
                                  {isDragging ? <FileUp className="w-8 h-8" /> : <Upload className="w-8 h-8" />}
                                </div>
                                
                                <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
                                  {isDragging ? 'Dă drumul fișierelor aici!' : 'Trage fișierele aici sau apasă pentru a alege'}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                                  Suportă imagini JPG, PNG, WEBP, GIF (max 20 MB) și video MP4, WEBM (max 100 MB)
                                </p>
                                
                                <button
                                  type="button"
                                  disabled={uploading}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    fileInputRef.current?.click();
                                  }}
                                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-full shadow-md hover:shadow-lg transition-all active:scale-95"
                                >
                                  <Upload className="w-4 h-4" />
                                  Alege fișiere din calculator
                                </button>
                              </div>

                              <input
                                ref={fileInputRef}
                                id="file-upload-input"
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                                multiple
                                onChange={(e) => {
                                  if (e.target.files && e.target.files.length > 0) {
                                    processIncomingFiles(e.target.files);
                                    e.target.value = '';
                                  }
                                }}
                                className="hidden"
                              />
                            </div>

                            {/* Staged files list & counter */}
                            {selectedFiles.length > 0 && (
                              <div className="mt-3 space-y-2">
                                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 px-1">
                                  <span className="flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                    {selectedFiles.length} {selectedFiles.length === 1 ? 'fișier pregătit' : 'fișiere pregătite'}
                                  </span>
                                  <span className="text-slate-500 tabular-nums text-[11px]">
                                    Total: {formatFileSize(Array.from(selectedFiles).reduce((sum, f) => sum + (f.size || 0), 0))}
                                  </span>
                                </div>

                                <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800">
                                  {Array.from(selectedFiles).map((file, idx) => {
                                    const isVid = file.type === 'video/mp4' || file.type === 'video/webm' || /\.(mp4|webm)$/i.test(file.name);
                                    return (
                                      <div
                                        key={`${file.name}_${file.size}_${idx}`}
                                        className="flex items-center justify-between gap-2 p-1.5 pt-2 first:pt-1.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800/60 shadow-2xs hover:border-brand-200 transition-all text-xs"
                                      >
                                        <div className="flex items-center gap-2 min-w-0 flex-1">
                                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                            isVid
                                              ? 'bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400'
                                              : 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                                          }`}>
                                            {isVid ? <Film className="w-4 h-4" /> : <FileImage className="w-4 h-4" />}
                                          </div>
                                          <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium text-slate-800 dark:text-slate-200" title={file.name}>
                                              {file.name}
                                            </p>
                                            <p className="text-[10px] text-slate-400">
                                              {isVid ? 'Video' : 'Imagine'} • {formatFileSize(file.size)}
                                            </p>
                                          </div>
                                        </div>

                                        {!uploading && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveFile(idx)}
                                            className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-full transition-colors"
                                            title="Elimină fișierul"
                                            aria-label={`Elimină ${file.name}`}
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Single file title & image duration edit */}
                            {selectedFiles.length === 1 && !uploading && (
                              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="sm:col-span-2 space-y-1.5">
                                  <Label className="text-xs font-semibold">Titlu afișare</Label>
                                  <Input
                                    value={formData.title}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                    placeholder="ex: Meniu Săptămânal"
                                    className="h-10 md:h-9 rounded-full text-base md:text-sm"
                                  />
                                </div>
                                {formData.type === 'image' && (
                                  <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold">Durată (sec)</Label>
                                    <Input
                                      type="number"
                                      min="1"
                                      max="3600"
                                      value={formData.duration}
                                      onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                                      className="h-10 md:h-9 rounded-full tabular-nums text-base md:text-sm"
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </TabsContent>

                        <TabsContent value="external" className="space-y-4 mt-4">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="sm:col-span-2 space-y-1.5">
                              <Label className="text-xs font-semibold">Titlu conținut *</Label>
                              <Input
                                disabled={uploading}
                                value={formData.title}
                                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                placeholder="ex: Promoție Weekend / Meniu Web"
                                className="rounded-full text-base md:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs font-semibold">Durată (sec)</Label>
                              <Input
                                type="number"
                                min="1"
                                max="3600"
                                disabled={uploading}
                                value={formData.duration}
                                onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                                className="rounded-full tabular-nums text-base md:text-sm"
                              />
                            </div>
                          </div>
                          <div>
                            <Label className="text-xs font-semibold">Tip Conținut Extern</Label>
                            <Select
                              disabled={uploading}
                              value={formData.type}
                              onValueChange={(value) => setFormData({ ...formData, type: value })}
                            >
                              <SelectTrigger className="mt-1.5 rounded-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="image">Imagine (Link Direct)</SelectItem>
                                <SelectItem value="video">Video (Link Direct)</SelectItem>
                                <SelectItem value="youtube">YouTube (Link/Embed)</SelectItem>
                                <SelectItem value="web">Pagină Web (URL)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-xs font-semibold">URL conținut (http:// sau https://) *</Label>
                            <Input
                              type="url"
                              disabled={uploading}
                              value={formData.file_url}
                              onChange={(e) => setFormData({ ...formData, file_url: e.target.value })}
                              placeholder={formData.type === 'youtube' ? "https://youtube.com/watch?v=..." : "https://..."}
                              className="mt-1.5 rounded-full text-base md:text-sm"
                            />
                          </div>
                        </TabsContent>
                      </Tabs>

                      {/* Progress Bar & ETA block when uploading */}
                      {uploading && (
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-brand-50/40 dark:from-slate-800 dark:to-slate-800/90 border border-brand-200 dark:border-brand-700 shadow-md space-y-3 animate-in fade-in duration-200">
                          {/* Top Header: File index, remaining count and total percentage */}
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-brand-500 text-white flex items-center justify-center shrink-0 shadow-sm animate-pulse">
                                <Loader2 className="w-4 h-4 animate-spin" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-extrabold uppercase tracking-wider text-brand-700 dark:text-brand-300">
                                    Fișierul {uploadProgress.currentFileIndex + 1} din {uploadProgress.totalFiles}
                                  </span>
                                  <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-brand-100 text-brand-800 dark:bg-brand-900/60 dark:text-brand-200 border border-brand-200/60 dark:border-brand-700/60">
                                    {uploadProgress.remainingFiles > 0
                                      ? `Mai sunt ${uploadProgress.remainingFiles} ${uploadProgress.remainingFiles === 1 ? 'fișier' : 'fișiere'}`
                                      : 'Ultimul fișier!'}
                                  </span>
                                </div>
                                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[280px] mt-0.5" title={uploadProgress.currentFileName}>
                                  {uploadProgress.currentFileName || 'Se transferă datele...'}
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <span className="text-2xl font-black tabular-nums bg-gradient-to-r from-brand-600 via-rose-500 to-amber-500 bg-clip-text text-transparent">
                                {uploadProgress.overallPercent}%
                              </span>
                            </div>
                          </div>

                          {/* Visual Progress Bar */}
                          <div className="space-y-1">
                            <div className="h-3.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden p-0.5 shadow-inner">
                              <div
                                className="h-full bg-gradient-to-r from-brand-500 via-rose-500 to-amber-500 rounded-full transition-all duration-300 ease-out relative"
                                style={{ width: `${Math.max(3, uploadProgress.overallPercent)}%` }}
                              >
                                <div className="absolute inset-0 bg-white/20 rounded-full animate-pulse" />
                              </div>
                            </div>

                            {uploadProgress.totalFiles > 1 && (
                              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                                <span>Progres fișier curent: {uploadProgress.filePercent}%</span>
                                <span className="font-medium text-brand-600 dark:text-brand-400">{uploadProgress.statusText}</span>
                              </div>
                            )}
                          </div>

                          {/* Metric Cards: Viteză, Transferat, Timp Rămas */}
                          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 text-center">
                            <div className="p-2 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
                              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                                <Zap className="w-3 h-3 text-amber-500" />
                                <span>Viteză</span>
                              </div>
                              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                {formatSpeed(uploadProgress.speedBytesPerSec)}
                              </div>
                            </div>

                            <div className="p-2 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
                              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                                <Upload className="w-3 h-3 text-brand-500" />
                                <span>Transferat</span>
                              </div>
                              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                                {formatFileSize(uploadProgress.totalLoadedBytes)} / {formatFileSize(uploadProgress.totalBatchBytes)}
                              </div>
                            </div>

                            <div className="p-2 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
                              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                                <Clock className="w-3 h-3 text-blue-500" />
                                <span>Timp rămas</span>
                              </div>
                              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                {formatEta(uploadProgress.remainingSeconds)}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex gap-3 pt-3">
                        <Button
                          type="submit"
                          disabled={uploading || (uploadMethod === 'file' && selectedFiles.length === 0)}
                          className="btn-primary flex-1 h-11 text-sm font-bold shadow-md hover:shadow-lg transition-all"
                        >
                          {uploading ? (
                            <span className="flex items-center gap-2">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Se încarcă ({uploadProgress.overallPercent}%)
                            </span>
                          ) : (
                            uploadMethod === 'file' && selectedFiles.length > 1
                              ? `Încarcă ${selectedFiles.length} fișiere`
                              : 'Adaugă'
                          )}
                        </Button>
                        <Button
                          type="button"
                          disabled={uploading}
                          onClick={() => setShowDialog(false)}
                          className="btn-secondary h-11"
                        >
                          Anulează
                        </Button>
                      </div>
                    </form>
                  </DialogContent>
            </Dialog>
          )}
        </div>

          {/* Main Layout Body */}
          <div className="flex flex-col lg:flex-row gap-3.5 lg:h-[calc(100vh-14.5rem)] lg:min-h-[540px]">
            {/* Sidebar Column (Left — compact narrow panels so Content Library gets max width) */}
            <div className="w-full lg:w-56 xl:w-60 shrink-0 lg:h-full lg:overflow-hidden flex flex-col">
              <FolderSidebar
                folders={folders}
                selectedFolder={selectedFolder}
                setSelectedFolder={setSelectedFolder}
                content={content}
                isAdmin={isAdmin}
                openFolderDialog={openFolderDialog}
                handleDeleteFolder={handleDeleteFolder}
                handleMoveToFolder={handleMoveToFolder}
                onAddContent={openUploadDialogWithFolder}
                screens={screens}
                onAssignToScreen={handleAssignToScreen}
                onRefresh={() => {
                  loadFolders();
                  loadContent();
                }}
              />
            </div>

            {/* Right Column (Content) */}
            <div className="flex-1 flex flex-col w-full min-w-0">
              <div className="glass-panel rounded-3xl overflow-hidden flex flex-col lg:h-full">
                {/* Header */}
                <div className="px-4 py-3 flex items-center justify-between border-b border-slate-100/80 dark:border-slate-800/80 shrink-0">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 bg-gradient-to-br from-brand-500 to-rose-600 rounded-full flex items-center justify-center shadow-sm">
                      <FileImage className="w-3.5 h-3.5 text-white" />
                    </div>
                    <h3 className="font-bold text-sm text-slate-800 dark:text-slate-200 tracking-tight">Bibliotecă Conținut</h3>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                    {typeFilteredContent.length} {typeFilteredContent.length === 1 ? 'element' : 'elemente'}
                  </span>
                </div>

                <div className="p-3 sm:p-4 flex-1 lg:overflow-y-auto custom-scrollbar">
                  {renderView(currentItems)}
                </div>

                {/* Pagination Footer */}
                <div className="px-4 py-3 border-t border-slate-200/60 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/70 shrink-0">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Afișează:</span>
                      <Select
                        value={String(itemsPerPage)}
                        onValueChange={(val) => {
                          const newItemsPerPage = val === 'all' ? 'all' : parseInt(val);
                          setItemsPerPage(newItemsPerPage);
                          localStorage.setItem('contentItemsPerPage', val);
                          setCurrentPage(1);
                        }}
                      >
                        <SelectTrigger
                          aria-label="Elemente pe pagină"
                          className="w-20 h-9 md:h-8 text-xs font-semibold tabular-nums rounded-full px-3"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="10">10</SelectItem>
                          <SelectItem value="25">25</SelectItem>
                          <SelectItem value="50">50</SelectItem>
                          <SelectItem value="100">100</SelectItem>
                          <SelectItem value="all">Toate</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>Pagina</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-full px-2.5 py-1 shadow-sm min-w-[2.25rem] text-center">
                        {currentPage}
                      </span>
                      <span>din {totalPages}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      aria-label="Pagina anterioară"
                      title="Pagina anterioară"
                      className="h-10 w-10 md:h-8 md:w-8 rounded-full border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      aria-label="Pagina următoare"
                      title="Pagina următoare"
                      className="h-10 w-10 md:h-8 md:w-8 rounded-full border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>

        {/* Fullscreen Media Lightbox Modal */}
        {previewItem && (
          <ContentLightboxModal
            item={previewItem}
            items={sortedContent}
            folders={folders}
            onClose={() => {
              setPreviewItem(null);
              setShowPreview(false);
            }}
            onNavigate={(newItem) => setPreviewItem(newItem)}
            onEdit={isAdmin() ? (itemToEdit) => {
              setPreviewItem(null);
              setShowPreview(false);
              setRenamingItem(itemToEdit);
              setNewTitle(itemToEdit.title);
              setEditBrands(Array.isArray(itemToEdit.brand) ? itemToEdit.brand : []);
              setShowRenameDialog(true);
            } : null}
          />
        )}

        {/* Rename Dialog */}
        < Dialog open={showRenameDialog} onOpenChange={setShowRenameDialog} >
          <DialogContent className="glass-panel">
            <DialogHeader>
              <DialogTitle>Editează conținutul</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleRenameContent} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label className="text-sm font-semibold">Titlu</Label>
                <Input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Introdu titlul..."
                  className="rounded-full text-base md:text-sm"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold">Branduri (Clienți)</Label>
                <div className="flex flex-wrap gap-2 p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl max-h-48 overflow-y-auto">
                  {brands.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">Niciun brand creat încă.</p>
                  ) : (
                    brands.map(brand => (
                      <label
                        key={brand.id}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border cursor-pointer transition-all ${editBrands.includes(brand.name)
                          ? 'bg-brand-50 border-brand-200 text-brand-700 shadow-sm'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:border-slate-600'
                          }`}
                      >
                        <input
                          type="checkbox"
                          className="hidden"
                          checked={editBrands.includes(brand.name)}
                          onChange={() => {
                            const newBrands = editBrands.includes(brand.name)
                              ? editBrands.filter(b => b !== brand.name)
                              : [...editBrands, brand.name];
                            setEditBrands(newBrands);
                          }}
                        />
                        {brand.logo_url && (
                          <div className="w-4 h-4 rounded-sm overflow-hidden shrink-0 border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                            <img src={brand.logo_url} className="w-full h-full object-contain" alt="" />
                          </div>
                        )}
                        <span className="text-xs font-medium">{brand.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowRenameDialog(false)}>
                  Anulează
                </Button>
                <Button type="submit" className="bg-brand-600 hover:bg-brand-700 text-white font-semibold flex-1 shadow-md">
                  Salvează modificările
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog >

        <SlideshowConfigDialog
          open={showSlideshowDialog}
          onOpenChange={setShowSlideshowDialog}
          onConfirm={handleCreateSlideshow}
          count={selectedItems.size}
          selectedContent={content.filter(item => selectedItems.has(item.id))}
        />

        {/* Safe Delete Confirmation Dialog */}
        <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-rose-600">
                <Trash2 className="h-5 w-5" />
                Confirmare Ștergere
              </DialogTitle>
            </DialogHeader>

            <div className="py-4 space-y-4">
              <p className="text-slate-600 dark:text-slate-400">
                Sigur dorești să ștergi fișierul <span className="font-semibold text-slate-900 dark:text-white">"{itemToDelete?.title}"</span>?
              </p>

              {isCheckingUsage ? (
                <div className="flex items-center gap-2 text-slate-400 italic py-2">
                  <div className="h-4 w-4 border-2 border-slate-300 dark:border-slate-600 border-t-slate-600 rounded-full animate-spin" />
                  Se verifică utilizarea...
                </div>
              ) : (
                (usageInfo.screens.length > 0 || usageInfo.playlists.length > 0) && (
                  <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-2xl p-5 space-y-4 shadow-sm">
                    <div className="flex items-start gap-3 text-rose-800 dark:text-rose-200 font-bold text-base">
                      <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <p>Fișierul rulează pe ecrane sau este într-un playlist!</p>
                    </div>
                    <div className="space-y-2 text-sm text-rose-700 dark:text-rose-300 bg-white/50 dark:bg-slate-900/60 p-3 rounded-xl border border-rose-100 dark:border-rose-800/50">
                      {usageInfo.screens.length > 0 && (
                        <div>
                          <span className="font-bold">Ecrane:</span> {usageInfo.screens.map(s => s.name).join(', ')}
                        </div>
                      )}
                      {usageInfo.playlists.length > 0 && (
                        <div>
                          <span className="font-bold">Playlist-uri:</span> {usageInfo.playlists.map(p => p.name).join(', ')}
                        </div>
                      )}
                    </div>
                    
                    <div className="mt-4 pt-4 border-t border-rose-200/60 dark:border-rose-800/50">
                      <label className="flex items-start gap-3 cursor-pointer group">
                        <input 
                          type="checkbox" 
                          className="mt-1 w-5 h-5 rounded border-rose-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                          checked={forceDeleteConfirm}
                          onChange={(e) => setForceDeleteConfirm(e.target.checked)}
                        />
                        <span className="text-sm font-bold text-rose-900 dark:text-rose-200 leading-tight">
                          Da, sunt de acord să scot automat fișierul din aceste locații pentru a-l putea șterge definitiv.
                        </span>
                      </label>
                    </div>
                  </div>
                )
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setShowDeleteConfirm(false)} disabled={isDeleting}>
                Anulează
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmDelete}
                disabled={isCheckingUsage || isDeleting || ((usageInfo.screens.length > 0 || usageInfo.playlists.length > 0) && !forceDeleteConfirm)}
                className={`transition-all ${((usageInfo.screens.length > 0 || usageInfo.playlists.length > 0) && !forceDeleteConfirm) ? 'bg-slate-300 hover:bg-slate-300 text-slate-500 dark:text-slate-400 cursor-not-allowed' : 'bg-rose-600 hover:bg-rose-700'}`}
              >
                {isDeleting ? 'Se șterge...' : 'Șterge Fișierul'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <ConfirmDialog />

      {/* Fullscreen Page Drag Overlay */}
      {isPageDragging && (
        <div
          onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onDragLeave={(e) => {
            e.preventDefault();
            pageDragCounter.current--;
            if (pageDragCounter.current <= 0) {
              setIsPageDragging(false);
              pageDragCounter.current = 0;
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsPageDragging(false);
            pageDragCounter.current = 0;
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              processIncomingFiles(e.dataTransfer.files);
              setShowDialog(true);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-md p-8 flex items-center justify-center animate-in fade-in duration-150"
        >
          <div className="w-full max-w-lg border-3 border-dashed border-white bg-white/95 dark:bg-slate-900/95 rounded-3xl p-10 text-center shadow-2xl flex flex-col items-center scale-100 animate-in zoom-in-95 duration-150">
            <div className="w-24 h-24 bg-brand-100 dark:bg-brand-950/80 rounded-full flex items-center justify-center mb-5 ring-12 ring-brand-500/20 shadow-inner">
              <Upload className="w-12 h-12 text-brand-600 dark:text-brand-400 animate-bounce" />
            </div>
            <h3 className="text-2xl font-black text-slate-900 dark:text-white mb-2">
              Plasează fișierele aici
            </h3>
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 max-w-sm">
              Dă drumul fișierelor pentru a le încărca direct în{' '}
              <span className="font-bold text-brand-600 dark:text-brand-400">
                {selectedFolder ? `folderul „${selectedFolder.name}”` : 'directorul Root (Toate fișierele)'}
              </span>
            </p>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
};
