import React, { useEffect, useState } from 'react';

const SIZE_CLASSES = {
  xs: { box: 'w-4 h-4 p-[1px]', text: 'text-[8px]', radius: 'rounded-full' },
  sm: { box: 'w-5 h-5 p-[1.5px]', text: 'text-[9px]', radius: 'rounded-full' },
  md: { box: 'w-6 h-6 p-[1.5px]', text: 'text-[10px]', radius: 'rounded-full' },
  lg: { box: 'w-10 h-10 p-1', text: 'text-sm', radius: 'rounded-xl' },
};

const getInitials = (name) => {
  const words = (name || '').trim().split(/[\s-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (name || 'OR').trim().slice(0, 2).toUpperCase();
};

export const OrgLogo = ({ org, name, logoUrl, size = 'sm', className = '' }) => {
  const resolvedName = org?.name || name || 'Organizație';
  const resolvedLogo = logoUrl ?? org?.logo_url ?? null;
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedLogo]);

  const preset = SIZE_CLASSES[size] || SIZE_CLASSES.sm;

  if (resolvedLogo && !imgError) {
    return (
      <span
        className={`inline-flex items-center justify-center bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 overflow-hidden shrink-0 shadow-sm ${preset.box} ${preset.radius} ${className}`}
      >
        <img
          src={resolvedLogo}
          alt={resolvedName}
          className="w-full h-full object-contain rounded-[inherit]"
          onError={() => setImgError(true)}
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/70 text-indigo-600 dark:text-indigo-400 font-bold leading-none shrink-0 ${preset.box} ${preset.radius} ${preset.text} ${className}`}
    >
      {getInitials(resolvedName)}
    </span>
  );
};
