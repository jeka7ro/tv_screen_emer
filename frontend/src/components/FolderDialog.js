import React, { useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Upload, Image as ImageIcon, X } from 'lucide-react';

export const FolderDialog = ({
    showFolderDialog,
    setShowFolderDialog,
    editingFolder,
    folderFormData,
    setFolderFormData,
    handleCreateFolder,
    handleUpdateFolder,
    handleIconUpload
}) => {
    const fileInputRef = useRef(null);
    const colorOptions = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

    const onFileSelect = (e) => {
        const file = e.target.files[0];
        if (file) {
            handleIconUpload(file);
        }
    };

    return (
        <Dialog open={showFolderDialog} onOpenChange={setShowFolderDialog}>
            <DialogContent className="glass-panel max-w-md overscroll-contain">
                <DialogHeader>
                    <DialogTitle>{editingFolder ? 'Editează folder' : 'Folder nou'}</DialogTitle>
                </DialogHeader>
                <form onSubmit={editingFolder ? handleUpdateFolder : handleCreateFolder} className="space-y-5">
                    <div>
                        <Label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Nume folder</Label>
                        <Input
                            className="mt-1.5 rounded-full text-base md:text-sm"
                            value={folderFormData.name}
                            onChange={(e) => setFolderFormData({ ...folderFormData, name: e.target.value })}
                            placeholder="Ex: Imagini produse"
                            required
                        />
                    </div>
                    <div>
                        <Label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Descriere (opțional)</Label>
                        <Input
                            className="mt-1.5 rounded-full text-base md:text-sm"
                            value={folderFormData.description}
                            onChange={(e) => setFolderFormData({ ...folderFormData, description: e.target.value })}
                            placeholder="Ex: Poze cu produsele noastre"
                        />
                    </div>

                    <div className="space-y-3">
                        <Label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Iconiță Folder (Imagine / Link)</Label>

                        <div className="flex items-center gap-4">
                            <div className="w-16 h-16 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-center overflow-hidden shrink-0 relative group">
                                {folderFormData.icon && folderFormData.icon !== 'folder' ? (
                                    <>
                                        <img src={folderFormData.icon} alt="Icon" className="w-full h-full object-cover" />
                                        <button
                                            type="button"
                                            onClick={() => setFolderFormData({ ...folderFormData, icon: 'folder' })}
                                            className="absolute top-0.5 right-0.5 bg-brand-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                                        >
                                            <X size={12} />
                                        </button>
                                    </>
                                ) : (
                                    <ImageIcon className="w-6 h-6 text-slate-300" />
                                )}
                            </div>

                            <div className="flex-1 space-y-2">
                                <Input
                                    className="rounded-full text-base md:text-sm h-9"
                                    value={folderFormData.icon === 'folder' ? '' : folderFormData.icon}
                                    onChange={(e) => setFolderFormData({ ...folderFormData, icon: e.target.value || 'folder' })}
                                    placeholder="Lipește link imagine (https://...)..."
                                />
                                <div className="flex items-center gap-2">
                                    <input
                                        type="file"
                                        ref={fileInputRef}
                                        onChange={onFileSelect}
                                        accept="image/jpeg,image/png,image/webp,image/gif"
                                        className="hidden"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        onClick={() => fileInputRef.current?.click()}
                                        title="Încarcă iconiță folder"
                                        aria-label="Încarcă iconiță folder"
                                        className="h-10 w-10 md:h-9 md:w-9 rounded-full shrink-0"
                                    >
                                        <Upload size={15} />
                                    </Button>
                                    {folderFormData.icon && folderFormData.icon !== 'folder' && (
                                        <span className="text-[10px] text-green-600 font-medium">Iconiță setată!</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div>
                        <Label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Culoare (pentru iconița standard)</Label>
                        <div className="flex gap-2 mt-2">
                            {colorOptions.map(color => (
                                <button
                                    key={color}
                                    type="button"
                                    aria-label={`Selectează culoarea ${color}`}
                                    onClick={() => setFolderFormData({ ...folderFormData, color })}
                                    className={`w-10 h-10 md:w-9 md:h-9 rounded-full transition-transform hover:scale-110 ${folderFormData.color === color ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : ''
                                        }`}
                                    style={{ backgroundColor: color }}
                                    title={color}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="flex gap-3 pt-4">
                        <Button type="submit" className="btn-primary flex-1 h-11">
                            {editingFolder ? 'Actualizează' : 'Creează Folder'}
                        </Button>
                        <Button type="button" onClick={() => setShowFolderDialog(false)} className="btn-secondary h-11">
                            Anulează
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
};
