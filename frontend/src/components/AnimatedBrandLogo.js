import React, { useState, useEffect } from 'react';
import logoArrow from '../assets/brand/logo_arrow.png';
import logoFrameLight from '../assets/brand/logo_frame_light.png';
import logoFrameDark from '../assets/brand/logo_frame_dark.png';
import logoWordmarkLight from '../assets/brand/logo_wordmark_light.png';
import logoWordmarkDark from '../assets/brand/logo_wordmark_dark.png';

const VARIANT_CONFIG = {
  full: {
    heightClass: 'h-9 sm:h-10',
    auraClass: '-inset-2.5',
    showWordmark: true,
  },
  icon: {
    heightClass: 'h-10 w-10',
    auraClass: '-inset-2',
    showWordmark: false,
  },
  login: {
    heightClass: 'h-16 sm:h-[4.25rem]',
    auraClass: '-inset-3',
    showWordmark: true,
  },
};

function useIsDarkTheme(disabled) {
  const [isDark, setIsDark] = useState(() =>
    !disabled && typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (disabled || typeof document === 'undefined') {
      setIsDark(false);
      return undefined;
    }
    const checkDark = () => setIsDark(document.documentElement.classList.contains('dark'));
    checkDark();
    const observer = new MutationObserver(checkDark);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [disabled]);

  return disabled ? false : isDark;
}

export const AnimatedBrandLogo = ({
  variant = 'full',
  forceLight = false,
  className = '',
}) => {
  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.full;
  const isLogin = variant === 'login';
  const isDark = useIsDarkTheme(forceLight);

  const frameSrc = isDark ? logoFrameDark : logoFrameLight;
  const wordmarkSrc = isDark ? logoWordmarkDark : logoWordmarkLight;

  return (
    <span
      className={`brand-logo-wrap group/logo relative inline-flex items-center justify-center ${
        cfg.heightClass
      } ${isLogin ? 'brand-logo-login' : ''} ${className}`}
    >
      {/* Interactive TV Screen + Smooth Gliding Arrow */}
      <span className="brand-tv-stage relative inline-flex items-center justify-center h-full aspect-[260/225] shrink-0">
        <span
          aria-hidden="true"
          className={`brand-logo-aura pointer-events-none absolute rounded-full ${cfg.auraClass}`}
        />

        <span className="brand-tv-frame relative w-full h-full inline-block">
          <img
            src={frameSrc}
            alt={cfg.showWordmark ? '' : 'GetApp Smart Displays'}
            aria-hidden={cfg.showWordmark ? 'true' : undefined}
            className="w-full h-full object-contain block select-none"
            draggable={false}
          />
          <img
            src={logoArrow}
            alt=""
            aria-hidden="true"
            className="brand-tv-arrow pointer-events-none absolute inset-0 w-full h-full object-contain select-none"
            draggable={false}
          />
        </span>
      </span>

      {/* Wordmark with silky liquid gloss */}
      {cfg.showWordmark && (
        <span className="brand-wordmark-wrap relative inline-flex items-center h-full ml-2 sm:ml-2.5 shrink-0">
          <span className="relative inline-block h-full aspect-[511/225]">
            <img
              src={wordmarkSrc}
              alt="GetApp Smart Displays"
              className="h-full w-full object-contain block select-none"
              draggable={false}
            />
            <span
              aria-hidden="true"
              className="brand-wordmark-sheen pointer-events-none absolute inset-0 overflow-hidden"
              style={{
                WebkitMaskImage: `url("${wordmarkSrc}")`,
                maskImage: `url("${wordmarkSrc}")`,
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
              }}
            />
          </span>
        </span>
      )}
    </span>
  );
};
