import React from 'react';

export interface CleanwiseMarkProps {
  className?: string;
  variant?: 'badge' | 'outline';
}

export const CleanwiseMark: React.FC<CleanwiseMarkProps> = ({
  className = 'w-8 h-8',
  variant = 'badge',
}) => {
  if (variant === 'outline') {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M16 2.75L27.5 9.35V22.65L16 29.25L4.5 22.65V9.35L16 2.75Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M16 7.8C11.9 10.4 10 14.4 11.1 18.6C11.9 21.4 14.2 23.4 16 24.3C17.8 23.4 20.1 21.4 20.9 18.6C22 14.4 20.1 10.4 16 7.8Z"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
        <path
          d="M16 10.5V23.8M16 15L19.2 12.9M16 18.2L12.8 16.1"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="10" fill="#07111F" />
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="38.5"
        rx="9.25"
        stroke="#10B981"
        strokeOpacity="0.4"
        strokeWidth="1.5"
      />
      <path
        d="M20 5L33 12.5V27.5L20 35L7 27.5V12.5L20 5Z"
        stroke="#10B981"
        strokeOpacity="0.45"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M20 9.4C14.8 12.7 12.4 17.8 13.8 23.1C14.8 26.7 17.7 29.2 20 30.3C22.3 29.2 25.2 26.7 26.2 23.1C27.6 17.8 25.2 12.7 20 9.4Z"
        fill="#10B981"
        fillOpacity="0.18"
        stroke="#10B981"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M20 12.6V29.8M20 18.4L24.1 15.7M20 22.5L15.9 19.8"
        stroke="#6EE7B7"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="20" cy="12.6" r="1.4" fill="#A7F3D0" />
    </svg>
  );
};

export interface CleanwiseWordmarkProps {
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
  compact?: boolean;
}

export const CleanwiseWordmark: React.FC<CleanwiseWordmarkProps> = ({
  showTagline = false,
  size = 'md',
  compact = false,
}) => {
  const iconSize =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg sm:text-xl';

  return (
    <span className="inline-flex items-center gap-2.5 min-w-0">
      <CleanwiseMark className={`${iconSize} shrink-0`} variant="badge" />
      {!compact && (
        <span className="flex flex-col items-start text-left min-w-0">
          <span
            className={`font-display ${textSize} font-bold tracking-tight text-[#0B192C] dark:text-white leading-none`}
          >
            CLEAN<span className="text-emerald-700 dark:text-emerald-400">WISE</span>
          </span>
          {showTagline && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tracking-wide mt-1 leading-none">
              Smarter Thinking. Cleaner Living.
            </span>
          )}
        </span>
      )}
    </span>
  );
};
