import React from 'react';
import { Folder, FolderPlus, FolderOpen, Edit2, Trash2, List as ListIcon, Plus, Monitor, RefreshCw } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { getScreenLiveness } from './ScreenRemoteModal';
import api from '../utils/api';

export const FolderSidebar = ({
    folders,
    selectedFolder,
    setSelectedFolder,
    content,
    isAdmin,
    openFolderDialog,
    handleDeleteFolder,
    handleMoveToFolder,
    onAddContent,
    screens = [],
    onAssignToScreen,
    onRefresh
}) => {
    // State for location filter
    const [selectedLocation, setSelectedLocation] = React.useState('all');

    // Extract unique locations (Cities)
    const locations = React.useMemo(() => {
        const cities = new Set(screens.map(s => s.city).filter(Boolean));
        return Array.from(cities).sort();
    }, [screens]);

    // Filter and Sort screens
    const filteredScreens = React.useMemo(() => {
        let result = [...screens];

        if (selectedLocation !== 'all') {
            result = result.filter(s => s.city === selectedLocation);
        }

        return result.sort((a, b) => {
            const cityA = (a.city || '').toLowerCase();
            const cityB = (b.city || '').toLowerCase();
            if (cityA !== cityB) return cityA.localeCompare(cityB);

            const locA = (a.location_name || '').toLowerCase();
            const locB = (b.location_name || '').toLowerCase();
            return locA.localeCompare(locB);
        });
    }, [screens, selectedLocation]);

    return (
        <div className="flex flex-col lg:h-full lg:overflow-hidden gap-3">

            {/* Folders Card - compact width */}
            <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl rounded-3xl border border-indigo-100/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-1 lg:min-h-0 overflow-hidden max-h-[300px] lg:max-h-none">
                <div className="px-3 py-2.5 flex items-center justify-between border-b border-indigo-100/60 dark:border-slate-800 shrink-0 bg-gradient-to-r from-indigo-50/80 via-purple-50/60 to-indigo-50/40 dark:from-indigo-950/50 dark:via-purple-950/35 dark:to-indigo-950/35">
                    <div className="flex items-center gap-2">
                        <div className="w-6 h-6 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-sm">
                            <FolderOpen className="w-3 h-3 text-white" />
                        </div>
                        <h3 className="font-bold text-xs text-indigo-900 dark:text-indigo-200 tracking-tight">Foldere</h3>
                    </div>
                    {isAdmin && (
                        <button
                            onClick={() => openFolderDialog()}
                            className="p-1.5 hover:bg-indigo-100/60 dark:hover:bg-indigo-900/50 rounded-full transition-all hover:scale-105 active:scale-95"
                            title="Folder nou"
                            aria-label="Folder nou"
                        >
                            <FolderPlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        </button>
                    )}
                </div>

                <div className="p-1.5 flex-1 overflow-y-auto custom-scrollbar">
                    {/* All Content */}
                    <button
                        onClick={() => setSelectedFolder(null)}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl transition-all mb-1 ${!selectedFolder
                            ? 'bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/60 dark:to-purple-950/50 text-indigo-700 dark:text-indigo-300 shadow-sm border border-indigo-100/60 dark:border-indigo-800/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-600 dark:text-slate-400'
                            }`}
                        onDragOver={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.add('bg-indigo-200', 'scale-[1.02]');
                        }}
                        onDragLeave={(e) => {
                            e.currentTarget.classList.remove('bg-indigo-200', 'scale-[1.02]');
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.remove('bg-indigo-200', 'scale-[1.02]');
                            const contentId = e.dataTransfer.getData('contentId');
                            if (contentId) {
                                handleMoveToFolder(contentId, null);
                            }
                        }}
                    >
                        <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                        <span className="flex-1 text-left text-xs font-semibold truncate">Toate fișierele</span>
                        <span className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full shrink-0 ${!selectedFolder ? 'bg-indigo-200/70 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-200' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                            {content.length}
                        </span>
                    </button>
                    
                    {/* Unassigned Content */}
                    <button
                        onClick={() => setSelectedFolder({ id: 'unassigned', name: 'Necategorizate' })}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl transition-all mb-2 ${selectedFolder?.id === 'unassigned'
                            ? 'bg-gradient-to-r from-slate-100 to-slate-200 text-slate-700 shadow-sm border border-slate-300/60 dark:from-slate-800 dark:to-slate-700 dark:text-slate-200 dark:border-slate-700'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-600 dark:text-slate-400'
                            }`}
                        onDragOver={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.add('bg-slate-200', 'scale-[1.02]', 'dark:bg-slate-700');
                        }}
                        onDragLeave={(e) => {
                            e.currentTarget.classList.remove('bg-slate-200', 'scale-[1.02]', 'dark:bg-slate-700');
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.remove('bg-slate-200', 'scale-[1.02]', 'dark:bg-slate-700');
                            const contentId = e.dataTransfer.getData('contentId');
                            if (contentId) {
                                handleMoveToFolder(contentId, null);
                            }
                        }}
                    >
                        <ListIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="flex-1 text-left text-xs font-semibold truncate">Necategorizate</span>
                        <span className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full shrink-0 ${selectedFolder?.id === 'unassigned' ? 'bg-slate-300/70 text-slate-800 dark:bg-slate-600 dark:text-slate-200' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                            {content.filter(item => !item.folder_id).length}
                        </span>
                    </button>
                    {/* Folder List */}
                    <div className="space-y-0.5">
                        {folders.map(folder => {
                            const folderContent = content.filter(item => String(item.folder_id) === String(folder.id));
                            const isSelected = selectedFolder?.id === folder.id;
                            const isIconUrl = folder.icon && (folder.icon.startsWith('http') || folder.icon.startsWith('/') || folder.icon.startsWith('data:'));

                            return (
                                <div
                                    key={folder.id}
                                    className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl transition-all group/f ${isSelected
                                        ? 'bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/60 dark:to-purple-950/50 shadow-sm border border-indigo-100/60 dark:border-indigo-800/50'
                                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                        }`}
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        e.currentTarget.classList.add('bg-indigo-200', 'scale-[1.02]');
                                    }}
                                    onDragLeave={(e) => {
                                        e.currentTarget.classList.remove('bg-indigo-200', 'scale-[1.02]');
                                    }}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        e.currentTarget.classList.remove('bg-indigo-200', 'scale-[1.02]');
                                        const contentId = e.dataTransfer.getData('contentId');
                                        if (contentId) {
                                            handleMoveToFolder(contentId, folder.id);
                                        }
                                    }}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setSelectedFolder(folder)}
                                        className="flex-1 flex items-center gap-2 text-left min-w-0"
                                    >
                                        {isIconUrl ? (
                                            <div className="w-4 h-4 rounded overflow-hidden shrink-0 border border-slate-200/60 dark:border-slate-700/60 bg-white dark:bg-slate-900 shadow-sm p-0.5">
                                                <img src={folder.icon} alt={folder.name} className="w-full h-full object-contain" />
                                            </div>
                                        ) : (
                                            <Folder className="w-3.5 h-3.5 shrink-0 transition-transform group-hover/f:scale-110" style={{ color: (folder.color === '#ef4444' || folder.color === '#dc2626') ? 'var(--brand-500)' : folder.color }} fill={(folder.color === '#ef4444' || folder.color === '#dc2626') ? 'var(--brand-500)' : folder.color} />
                                        )}
                                        <span className="flex-1 text-xs font-medium text-slate-700 dark:text-slate-300 truncate leading-tight" title={folder.name}>{folder.name}</span>
                                    </button>

                                    <div className="shrink-0 flex items-center gap-0.5">
                                        {isAdmin && (
                                            <div className="flex lg:hidden lg:group-hover/f:flex lg:group-focus-within/f:flex items-center gap-0.5">
                                                <button
                                                    type="button"
                                                    onClick={() => onAddContent(folder)}
                                                    className="w-6 h-6 flex items-center justify-center hover:bg-white dark:hover:bg-slate-800 rounded-full transition-colors"
                                                    title="Adaugă conținut"
                                                    aria-label={`Adaugă conținut în ${folder.name}`}
                                                >
                                                    <Plus className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openFolderDialog(folder)}
                                                    className="w-6 h-6 flex items-center justify-center hover:bg-white dark:hover:bg-slate-800 rounded-full transition-colors"
                                                    title="Editează folder"
                                                    aria-label={`Editează folder ${folder.name}`}
                                                >
                                                    <Edit2 className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteFolder(folder.id)}
                                                    className="w-6 h-6 flex items-center justify-center hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-full transition-colors"
                                                    title="Șterge folder"
                                                    aria-label={`Șterge folder ${folder.name}`}
                                                >
                                                    <Trash2 className="w-3 h-3 text-rose-500" />
                                                </button>
                                            </div>
                                        )}
                                        <span className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-full shrink-0 min-w-[20px] text-center font-bold ${isSelected ? 'bg-indigo-200/70 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-200' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                                            {folderContent.length}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                        {folders.length === 0 && (
                            <p className="text-[10px] text-slate-400 text-center py-4 bg-slate-50/50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
                                Niciun folder
                            </p>
                        )}
                    </div>
                </div>
            </div>

            {/* Screens Card - compact width */}
            <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl rounded-3xl border border-emerald-100/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-1 lg:min-h-0 overflow-hidden max-h-[260px] lg:max-h-none">
                <div className="px-3 py-2.5 flex items-center justify-between border-b border-emerald-100/60 dark:border-slate-800 shrink-0 bg-gradient-to-r from-emerald-50/80 via-teal-50/60 to-emerald-50/40 dark:from-emerald-950/50 dark:via-teal-950/35 dark:to-emerald-950/35">
                    <div className="flex items-center gap-1.5">
                        <div className="w-6 h-6 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl flex items-center justify-center shadow-sm">
                            <Monitor className="w-3 h-3 text-white" />
                        </div>
                        <h3 className="font-bold text-xs text-emerald-900 dark:text-emerald-200 tracking-tight">Ecrane</h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <button
                            onClick={onRefresh}
                            className="p-1 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/50 rounded-full transition-all text-emerald-500 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300 group/refresh hover:scale-105 active:scale-95"
                            title="Refresh"
                            aria-label="Reîncarcă ecrane"
                        >
                            <RefreshCw className="w-3 h-3 group-hover/refresh:rotate-180 transition-transform duration-500" />
                        </button>
                        {locations.length > 0 && (
                            <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                                <SelectTrigger
                                    aria-label="Filtrează ecrane după oraș"
                                    className="h-6 md:h-6 text-[10px] border-emerald-200/80 dark:border-emerald-800/60 rounded-full px-2 py-0 bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 w-auto max-w-[78px] gap-1"
                                >
                                    <SelectValue placeholder="Toate" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Toate</SelectItem>
                                    {locations.map(city => (
                                        <SelectItem key={city} value={city}>{city}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                        <span className="text-[10px] font-bold tabular-nums text-emerald-600 dark:text-emerald-300 bg-emerald-100/70 dark:bg-emerald-950/70 px-1.5 py-0.5 rounded-full border border-emerald-200/60 dark:border-emerald-800/60">
                            {filteredScreens.length}
                        </span>
                    </div>
                </div>

                <div className="p-2 pb-2.5 grid grid-cols-2 gap-1.5 flex-1 overflow-y-auto custom-scrollbar content-start">
                    {filteredScreens.map(screen => {
                        const live = getScreenLiveness(screen);
                        const isLive = live.state === 'live';
                        const isStalled = live.state === 'stalled';
                        return (
                        <div
                            key={screen.id}
                            className={`rounded-xl p-2 transition-all cursor-default group/s flex flex-col border ${isLive
                                ? 'bg-gradient-to-br from-white dark:from-slate-900 to-emerald-50/30 dark:to-emerald-950/25 border-emerald-100/60 dark:border-emerald-900/50 hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-sm'
                                : isStalled
                                    ? 'bg-gradient-to-br from-white dark:from-slate-900 to-amber-50/40 dark:to-amber-950/25 border-amber-200/70 dark:border-amber-900/50 hover:border-amber-300'
                                    : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700'
                                }`}
                            onDragOver={(e) => {
                                e.preventDefault();
                                e.currentTarget.classList.add('border-indigo-500', 'bg-indigo-50/50', 'shadow-md');
                            }}
                            onDragLeave={(e) => {
                                e.currentTarget.classList.remove('border-indigo-500', 'bg-indigo-50/50', 'shadow-md');
                            }}
                            onDrop={(e) => {
                                e.preventDefault();
                                e.currentTarget.classList.remove('border-indigo-500', 'bg-indigo-50/50', 'shadow-md');
                                const contentId = e.dataTransfer.getData('contentId');
                                if (contentId && onAssignToScreen) {
                                    onAssignToScreen(contentId, screen.id);
                                }
                            }}
                        >
                            <div className="flex items-start gap-1.5 flex-1">
                                <div className={`w-1.5 h-1.5 rounded-full mt-1 shrink-0 ${isLive ? 'bg-emerald-500 animate-pulse shadow-sm shadow-emerald-300' : isStalled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                                <div className="flex-1 min-w-0">
                                    <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200 leading-tight truncate" title={screen.name}>{screen.name}</p>
                                    <p className={`text-[9px] uppercase tracking-wider font-semibold mt-0.5 ${isLive ? 'text-emerald-600 dark:text-emerald-400' : isStalled ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'}`}>
                                        {isLive ? 'Online' : isStalled ? 'Semnal oprit' : 'Offline'}
                                    </p>
                                    {screen.current_content_title && (
                                        <p className="text-[8px] text-indigo-600 font-medium truncate bg-indigo-50 dark:bg-indigo-950/50 px-1 py-0.5 rounded mt-1">
                                            {screen.current_content_title}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                        );
                    })}
                    {filteredScreens.length === 0 && (
                        <p className="text-[10px] text-slate-400 text-center py-4 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 col-span-2">
                            Niciun ecran găsit
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
};
