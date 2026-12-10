import React from 'react';
import { LayoutGrid, List } from 'lucide-react';

export const ViewToggle = ({ viewMode, setViewMode }) => {
    return (
        <div className="flex bg-slate-100/80 dark:bg-slate-800/80 p-1 rounded-full border border-slate-200/80 dark:border-slate-700">
            <button
                type="button"
                aria-label="Vedere Grid"
                onClick={() => setViewMode('grid')}
                className={`p-2 md:p-1.5 rounded-full transition-colors ${viewMode === 'grid'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                title="Grid"
            >
                <LayoutGrid className="w-4 h-4" />
            </button>
            <button
                type="button"
                aria-label="Vedere Listă"
                onClick={() => setViewMode('list')}
                className={`p-2 md:p-1.5 rounded-full transition-colors ${viewMode === 'list'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                title="Listă"
            >
                <List className="w-4 h-4" />
            </button>
        </div>
    );
};
