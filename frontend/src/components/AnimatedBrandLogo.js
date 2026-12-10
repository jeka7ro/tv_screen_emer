import React from 'react';

const LOGO_ASSETS = {
  full: {
    light: '/logo_smart_display.png?v=2',
    dark: '/logo_smart_display_dark.png?v=1',
    sizeClass: 'h-9 sm:h-10 w-auto object-contain max-w-full',
    auraClass: 'left-0 top-1/2 -translate-y-1/2 w-14 h-12',
  },
  icon: {
    light: '/favicon.png?v=2',
    dark: '/favicon_dark.png?v=1',
    sizeClass: 'w-10 h-10 object-contain',
    auraClass: 'inset-0 m-auto w-11 h-11',
  },
  login: {
    light: '/logo_smart_display.png?v=2',
    dark: '/logo_smart_display_dark.png?v=1',
    sizeClass: 'h-16 w-auto object-contain max-w-full',
    auraClass: 'left-2 top-1/2 -translate-y-1/2 w-24 h-20',
  },
};

export const AnimatedBrandLogo = ({
  variant = 'full',
  forceLight = false,
  className = '',
}) => {
  const config = LOGO_ASSETS[variant] || LOGO_ASSETS.full;
  const isLogin = variant === 'login';

  const renderLayer = (src, visibilityClass) => (
    <span className={`relative inline-block ${visibilityClass}`}>
      <img
        src={src}
        alt="GetApp Smart Displays"
        className={`${config.sizeClass} block select-none`}
        draggable={false}
      />
      <span
        aria-hidden="true"
        className="brand-logo-sheen pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          WebkitMaskImage: `url("${src}")`,
          maskImage: `url("${src}")`,
          WebkitMaskSize: 'contain',
          maskSize: 'contain',
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
          WebkitMaskPosition: 'center',
          maskPosition: 'center',
        }}
      />
    </span>
  );

  return (
    <span
      className={`brand-logo-wrap group/logo relative inline-flex items-center justify-center ${
        isLogin ? 'brand-logo-login' : ''
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`brand-logo-aura pointer-events-none absolute rounded-full ${config.auraClass}`}
      />
      <span className="brand-logo-surface relative inline-flex items-center justify-center">
        {forceLight ? (
          renderLayer(config.light, '')
        ) : (
          <>
            {renderLayer(config.light, 'dark:hidden')}
            {renderLayer(config.dark, 'hidden dark:inline-block')}
          </>
        )}
      </span>
    </span>
  );
};
