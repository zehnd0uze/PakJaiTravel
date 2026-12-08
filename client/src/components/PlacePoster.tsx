import React, { useId, useState } from 'react';
import './PlacePoster.css';

/**
 * Small pastel risograph-style posters of the Chiang Dao places in the trip
 * planner. Flat pastel shapes with no outlines, a slightly offset second
 * "ink" layer, a fine grain, an open sky, cloud-shaped bushes, tiny white
 * birds and a colour band locking the base.
 *
 * Drawn in a 120 × 150 box (4:5 poster). Decorative only.
 *
 * Each place also has a richer poster made with Google Flow in the same
 * style (public/posters/<id>.webp). It loads over the drawing, so the
 * drawing shows while it loads or if the file is missing.
 */

const C = {
  cream: '#FBF3E6',
  peach: '#F6D3BC',
  blush: '#F2B5AA',
  coral: '#E58F73',
  butter: '#F3DE9C',
  sand: '#EAD2B0',
  sage: '#A9C3B0',
  sageDk: '#7FA393',
  teal: '#8CC3C4',
  sky: '#CFE4EA',
  lilac: '#CDBFE0',
  forest: '#3E6B5A',
  white: '#FFFFFF',
};

/** a flat shape plus its misregistered second ink, nudged down-right */
const Ink: React.FC<{ d: string; fill: string; ink?: string }> = ({ d, fill, ink = C.blush }) => (
  <>
    <path d={d} fill={ink} opacity={0.55} transform="translate(1.6 1.1)" />
    <path d={d} fill={fill} />
  </>
);

/** cloud-shaped bush */
const Bush: React.FC<{ x: number; y: number; r: number; fill: string }> = ({ x, y, r, fill }) => (
  <g fill={fill}>
    <circle cx={x - r * 0.9} cy={y + r * 0.3} r={r * 0.72} />
    <circle cx={x + r * 0.95} cy={y + r * 0.25} r={r * 0.8} />
    <circle cx={x} cy={y} r={r} />
  </g>
);

/** a few tiny white birds for scale */
const Birds: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <g fill="none" stroke={C.white} strokeWidth={0.9} strokeLinecap="round">
    <path d={`M${x} ${y}q1.6 -1.6 3.2 0q1.6 -1.6 3.2 0`} />
    <path d={`M${x + 9} ${y - 5}q1.3 -1.3 2.6 0q1.3 -1.3 2.6 0`} />
    <path d={`M${x + 4} ${y - 10}q1 -1 2 0q1 -1 2 0`} />
  </g>
);

/** the base band */
const Band: React.FC<{ fill: string; stripe: string }> = ({ fill, stripe }) => (
  <>
    <rect x={0} y={132} width={120} height={18} fill={fill} />
    <rect x={0} y={132} width={120} height={2.5} fill={stripe} />
  </>
);

const House: React.FC<{ x: number; y: number; roof: string; s?: number }> = ({ x, y, roof, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-7 0v8M7 0v8M0 0v8" stroke={C.forest} strokeWidth={1} opacity={0.6} />
    <rect x={-9} y={-9} width={18} height={10} fill={C.sand} />
    <rect x={-2} y={-6} width={4} height={7} fill={C.forest} opacity={0.7} />
    <path d="M-13 -8L0 -19L13 -8Z" fill={roof} />
  </g>
);

type Scene = (ids: { sky: string }) => React.ReactNode;

const SCENES: Record<string, { sky: [string, string]; draw: Scene }> = {
  // temple cave at the foot of Doi Luang
  'chiang-dao-cave': {
    sky: [C.peach, C.cream],
    draw: () => (
      <>
        <circle cx={90} cy={30} r={12} fill={C.blush} />
        <Birds x={22} y={34} />
        <Ink d="M0 118L14 84L24 92L40 52L52 66L62 40L76 60L88 54L104 80L120 72V132H0Z" fill={C.sage} ink={C.lilac} />
        <path d="M40 52L46 60L44 78L52 66ZM62 40L66 52L62 70L76 60Z" fill={C.cream} opacity={0.35} />
        <Ink d="M0 132V110L20 104L36 112L60 100L84 110L104 102L120 108V132Z" fill={C.sageDk} ink={C.teal} />
        <path d="M47 132V119Q60 98 73 119V132Z" fill={C.forest} />
        <path d="M52 112L60 105L68 112Z" fill={C.butter} />
        <path d="M89 120L92 108L95 120Z" fill={C.white} />
        <rect x={87} y={120} width={10} height={3} fill={C.white} />
        <Bush x={14} y={126} r={8} fill={C.coral} />
        <Bush x={106} y={127} r={7} fill={C.butter} />
        <Band fill={C.butter} stripe={C.coral} />
      </>
    ),
  },
  // forest temple up a long stone staircase
  'wat-tham-pha-plong': {
    sky: [C.lilac, C.peach],
    draw: () => (
      <>
        <circle cx={94} cy={28} r={10} fill={C.butter} />
        <Birds x={16} y={30} />
        <Ink d="M6 132Q36 44 64 38Q94 44 116 132Z" fill={C.sage} ink={C.coral} />
        <path d="M62 132V122L70 114L56 102L67 90L57 78L66 64L64 54" fill="none" stroke={C.cream} strokeWidth={3} strokeLinejoin="round" />
        <path d="M57 54H71L69 48Q64 40 64 35Q64 40 59 48Z" fill={C.white} />
        <path d="M64 35V27" stroke={C.butter} strokeWidth={1.4} />
        <Bush x={34} y={96} r={7} fill={C.sageDk} />
        <Bush x={90} y={92} r={6} fill={C.teal} />
        <Bush x={42} y={118} r={8} fill={C.forest} />
        <Bush x={86} y={120} r={7} fill={C.sageDk} />
        <Bush x={12} y={127} r={7} fill={C.blush} />
        <Bush x={110} y={127} r={7} fill={C.butter} />
        <Band fill={C.coral} stripe={C.butter} />
      </>
    ),
  },
  // grassy ridge with a tent and Doi Luang behind
  'den-ya-khat': {
    sky: [C.sky, C.cream],
    draw: () => (
      <>
        <circle cx={30} cy={32} r={10} fill={C.peach} />
        <Birds x={78} y={30} />
        <Ink d="M0 92L22 66L36 74L58 44L74 62L92 50L120 80V100H0Z" fill={C.lilac} ink={C.blush} />
        <path d="M0 104Q30 86 60 100T120 96V132H0Z" fill={C.butter} />
        <Ink d="M0 120Q40 104 80 118T120 114V132H0Z" fill={C.sand} ink={C.coral} />
        <path d="M29 114L40 99L51 114Z" fill={C.coral} />
        <path d="M40 114V105L43.5 114Z" fill={C.forest} />
        <Bush x={96} y={124} r={7} fill={C.sage} />
        <Bush x={10} y={128} r={6} fill={C.sageDk} />
        <Band fill={C.sage} stripe={C.cream} />
      </>
    ),
  },
  // jagged summit above a sea of mist at dawn
  'doi-luang-summit': {
    sky: [C.coral, C.butter],
    draw: () => (
      <>
        <circle cx={60} cy={72} r={24} fill={C.cream} opacity={0.9} />
        <Birds x={18} y={26} />
        <Ink d="M0 132V104L18 88L30 94L48 50L56 58L64 38L74 56L82 52L98 80L120 72V132Z" fill={C.sageDk} ink={C.lilac} />
        <path d="M64 38L68 50L62 62L74 56ZM48 50L50 62L56 58Z" fill={C.sage} />
        <path d="M64 38V30" stroke={C.forest} strokeWidth={1} />
        <path d="M64 30h5l-1.5 2 1.5 2h-5Z" fill={C.coral} />
        <rect x={-6} y={100} width={58} height={7} rx={3.5} fill={C.white} opacity={0.85} />
        <rect x={64} y={106} width={64} height={7} rx={3.5} fill={C.white} opacity={0.85} />
        <rect x={20} y={116} width={70} height={7} rx={3.5} fill={C.white} opacity={0.75} />
        <Bush x={12} y={128} r={7} fill={C.forest} />
        <Bush x={108} y={128} r={7} fill={C.blush} />
        <Band fill={C.lilac} stripe={C.white} />
      </>
    ),
  },
  // limestone tiers and a turquoise pool
  'si-sangwan-waterfall': {
    sky: [C.sky, C.cream],
    draw: () => (
      <>
        <circle cx={60} cy={26} r={9} fill={C.butter} />
        <Birds x={50} y={44} />
        <Ink d="M0 132V48Q22 44 36 58L42 132Z" fill={C.sage} ink={C.teal} />
        <Ink d="M120 132V54Q100 48 84 60L78 132Z" fill={C.sage} ink={C.teal} />
        <path d="M44 60H76L80 132H40Z" fill={C.teal} />
        <g stroke={C.white} strokeWidth={1.1} opacity={0.85}>
          <path d="M50 64V78M57 64V80M64 64V78M71 64V80" />
          <path d="M48 86V98M55 86V100M63 86V98M71 86V100" />
          <path d="M46 106V118M54 106V120M63 106V118M72 106V120" />
        </g>
        <rect x={42} y={81} width={36} height={4} rx={2} fill={C.cream} />
        <rect x={40} y={101} width={40} height={4} rx={2} fill={C.cream} />
        <ellipse cx={60} cy={127} rx={36} ry={6} fill={C.sky} />
        <Bush x={16} y={50} r={8} fill={C.sageDk} />
        <Bush x={104} y={55} r={7} fill={C.forest} />
        <Bush x={14} y={124} r={8} fill={C.coral} />
        <Bush x={106} y={125} r={7} fill={C.blush} />
        <Band fill={C.sageDk} stripe={C.sky} />
      </>
    ),
  },
  // hill village of stilt houses
  'ban-na-lao-mai': {
    sky: [C.peach, C.cream],
    draw: () => (
      <>
        <circle cx={86} cy={30} r={11} fill={C.blush} />
        <Birds x={20} y={36} />
        <Ink d="M0 96L26 68L44 80L66 56L90 74L120 62V104H0Z" fill={C.lilac} ink={C.blush} />
        <Ink d="M0 112Q60 88 120 106V132H0Z" fill={C.sage} ink={C.teal} />
        <House x={30} y={112} roof={C.coral} />
        <House x={64} y={104} roof={C.forest} s={1.1} />
        <House x={96} y={114} roof={C.butter} s={0.9} />
        <Bush x={12} y={127} r={7} fill={C.sageDk} />
        <Bush x={48} y={128} r={6} fill={C.blush} />
        <Bush x={110} y={127} r={7} fill={C.coral} />
        <Band fill={C.butter} stripe={C.sageDk} />
      </>
    ),
  },
  // green valley with a winding river and terraces
  'muang-kong': {
    sky: [C.sky, C.lilac],
    draw: () => (
      <>
        <circle cx={60} cy={34} r={10} fill={C.cream} />
        <Birds x={82} y={30} />
        <Ink d="M0 132V60Q30 62 60 104Q90 62 120 58V132Z" fill={C.sage} ink={C.lilac} />
        <g fill="none" stroke={C.butter} strokeWidth={2.2} strokeLinecap="round">
          <path d="M4 76Q22 78 36 92" />
          <path d="M4 88Q22 90 32 102" />
          <path d="M84 92Q98 78 116 76" />
          <path d="M88 102Q98 90 116 88" />
        </g>
        <path d="M60 104Q50 112 62 118Q76 124 58 132" fill="none" stroke={C.teal} strokeWidth={7} strokeLinecap="round" />
        <path d="M60 104Q50 112 62 118Q76 124 58 132" fill="none" stroke={C.white} strokeWidth={1} opacity={0.7} />
        <House x={30} y={118} roof={C.coral} s={0.8} />
        <House x={92} y={116} roof={C.forest} s={0.8} />
        <Bush x={12} y={127} r={7} fill={C.forest} />
        <Bush x={108} y={127} r={7} fill={C.blush} />
        <Band fill={C.sage} stripe={C.butter} />
      </>
    ),
  },
  // Tuesday morning market stalls
  'tuesday-market': {
    sky: [C.butter, C.cream],
    draw: () => (
      <>
        <circle cx={24} cy={28} r={9} fill={C.coral} opacity={0.8} />
        <Birds x={84} y={28} />
        <Ink d="M0 100L24 70L40 80L62 50L80 68L96 58L120 84V108H0Z" fill={C.lilac} ink={C.sky} />
        <rect x={0} y={104} width={120} height={28} fill={C.sand} />
        {[8, 44, 80].map((x, i) => (
          <g key={x}>
            <path d={`M${x + 2} 98V122M${x + 30} 98V122`} stroke={C.forest} strokeWidth={1.2} opacity={0.6} />
            <path d={`M${x - 2} 92H${x + 34}V99H${x - 2}Z`} fill={[C.coral, C.teal, C.sageDk][i]} />
            <path d={`M${x + 4} 92V99M${x + 12} 92V99M${x + 20} 92V99M${x + 28} 92V99`} stroke={C.white} strokeWidth={2.6} />
            <rect x={x} y={112} width={32} height={5} fill={C.cream} />
            <circle cx={x + 7} cy={110} r={2.6} fill={C.butter} />
            <circle cx={x + 14} cy={110} r={2.6} fill={C.coral} />
            <circle cx={x + 21} cy={110} r={2.6} fill={C.sage} />
            <circle cx={x + 27} cy={110} r={2.2} fill={C.blush} />
          </g>
        ))}
        <path d="M100 84a12 8 0 0 1 24 0Z" fill={C.blush} />
        <path d="M112 84V100" stroke={C.forest} strokeWidth={1} />
        <Bush x={12} y={128} r={6} fill={C.sage} />
        <Bush x={106} y={128} r={7} fill={C.butter} />
        <Band fill={C.coral} stripe={C.cream} />
      </>
    ),
  },
  // shophouse row under Doi Luang
  'chiang-dao-town': {
    sky: [C.lilac, C.peach],
    draw: () => (
      <>
        <circle cx={96} cy={26} r={9} fill={C.butter} />
        <Birds x={16} y={30} />
        <Ink d="M0 104L18 76L30 82L50 46L60 58L70 40L84 60L100 54L120 80V112H0Z" fill={C.sage} ink={C.blush} />
        {[
          { x: 4, w: 24, h: 30, f: C.cream },
          { x: 28, w: 22, h: 38, f: C.blush },
          { x: 50, w: 24, h: 32, f: C.sand },
          { x: 74, w: 22, h: 40, f: C.cream },
          { x: 96, w: 22, h: 30, f: C.peach },
        ].map(b => (
          <g key={b.x}>
            <rect x={b.x} y={132 - b.h} width={b.w} height={b.h} fill={b.f} />
            <rect x={b.x - 1} y={132 - b.h} width={b.w + 2} height={2.5} fill={C.coral} opacity={0.7} />
            <rect x={b.x + 4} y={136 - b.h} width={5} height={6} fill={C.teal} />
            <rect x={b.x + b.w - 9} y={136 - b.h} width={5} height={6} fill={C.teal} />
            <rect x={b.x + 3} y={121} width={b.w - 6} height={11} fill={C.forest} opacity={0.75} />
          </g>
        ))}
        <Band fill={C.sageDk} stripe={C.butter} />
      </>
    ),
  },
};

const FALLBACK = 'chiang-dao-cave';

const POSTER_IMAGES = new Set(Object.keys(SCENES));

export const PlacePoster: React.FC<{ placeId: string; className?: string }> = ({ placeId, className }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const scene = SCENES[placeId] || SCENES[FALLBACK];
  const [imageState, setImageState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const hasImage = POSTER_IMAGES.has(placeId) && imageState !== 'failed';
  const skyId = `ps-sky-${uid}`;
  const grainId = `ps-grain-${uid}`;

  return (
    <span className={`place-poster${className ? ` ${className}` : ''}`} aria-hidden="true">
      <svg
        className="place-poster-art"
        viewBox="0 0 120 150"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={scene.sky[0]} />
            <stop offset="0.7" stopColor={scene.sky[1]} />
          </linearGradient>
          <filter id={grainId} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={7} stitchTiles="stitch" />
            <feColorMatrix values="0 0 0 0 0.24  0 0 0 0 0.2  0 0 0 0 0.18  0 0 0 1.7 -0.72" />
          </filter>
        </defs>
        <rect width={120} height={150} fill={`url(#${skyId})`} />
        {scene.draw({ sky: skyId })}
        <rect width={120} height={150} filter={`url(#${grainId})`} opacity={0.55} style={{ mixBlendMode: 'multiply' }} />
      </svg>
      {hasImage && (
        <img
          className={`place-poster-img${imageState === 'ready' ? ' is-ready' : ''}`}
          src={`/posters/${placeId}.webp`}
          alt=""
          width={480}
          height={596}
          loading="lazy"
          decoding="async"
          onLoad={() => setImageState('ready')}
          onError={() => setImageState('failed')}
        />
      )}
    </span>
  );
};

export default PlacePoster;
