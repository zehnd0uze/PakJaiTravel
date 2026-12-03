import React from 'react';

/**
 * PakJai mark: the Thai letter พ (first letter of พักใจ) drawn as one line,
 * its middle stroke forming the Doi Luang peak, with the morning sun above.
 * Stroke follows `currentColor`; the sun uses the `.logo-mark-sun` fill.
 */
export const LogoMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <circle cx="7.6" cy="8.4" r="2.4" stroke="currentColor" strokeWidth="2.4" />
    <path
      d="M7.6 10.8V25.2L16 14L24.4 25.2V6"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle className="logo-mark-sun" cx="16" cy="7.6" r="2.4" fill="#E08D67" />
  </svg>
);
