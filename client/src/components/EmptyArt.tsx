import React from 'react';
import './EmptyArt.css';

export type EmptyArtName = 'empty-saved' | 'empty-journal' | 'empty-search' | 'empty-trip' | 'not-found';

/** a few tiny white birds gliding across the sky, each at its own height and pace */
const BIRDS = [
  { y: 46, s: 1, dur: 26, delay: -4 },
  { y: 62, s: 0.8, dur: 31, delay: -15 },
  { y: 36, s: 0.65, dur: 36, delay: -24 },
];

/**
 * Pastel risograph scene shown above the message on an empty page
 * (made with Google Flow in the same style as the place posters).
 * It drifts slowly, with birds gliding across and, if asked, mist rolling
 * by. Decorative only: the heading and text next to it carry the meaning.
 * All motion stops for people who ask for reduced motion.
 */
export const EmptyArt: React.FC<{ name: EmptyArtName; size?: 'md' | 'sm'; mist?: boolean }> = ({
  name,
  size = 'md',
  mist = false,
}) => (
  <span className={`empty-art empty-art--${size}`} aria-hidden="true">
    <img
      className="empty-art-img"
      src={`/art/${name}.webp`}
      alt=""
      width={640}
      height={480}
      loading="lazy"
      decoding="async"
    />
    {mist && <span className="empty-art-mist" />}
    <svg className="empty-art-birds" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" focusable="false">
      {BIRDS.map((b, i) => (
        <g
          key={i}
          className="empty-art-bird"
          style={{ animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s` }}
        >
          <g transform={`translate(0 ${b.y}) scale(${b.s})`}>
            <path
              className="empty-art-wing"
              d="M0 0q3.5 -3.5 7 0q3.5 -3.5 7 0"
              style={{ animationDelay: `${i * -0.23}s` }}
            />
          </g>
        </g>
      ))}
    </svg>
  </span>
);

export default EmptyArt;
