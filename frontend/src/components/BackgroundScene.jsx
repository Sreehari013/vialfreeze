function RealisticSnowflake({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* 6 main crystal arms */}
        <line x1="32" y1="3" x2="32" y2="61" />
        <line x1="6.9" y1="17.5" x2="57.1" y2="46.5" />
        <line x1="57.1" y1="17.5" x2="6.9" y2="46.5" />
        {/* Outer dendritic branches */}
        <polyline points="26,10 32,16 38,10" />
        <polyline points="26,54 32,48 38,54" />
        <polyline points="11,26 18,24 16,17" />
        <polyline points="53,38 46,40 48,47" />
        <polyline points="48,17 46,24 53,26" />
        <polyline points="16,47 18,40 11,38" />
        {/* Inner crystal branches */}
        <polyline points="28,19 32,23 36,19" strokeWidth="1.5" />
        <polyline points="28,45 32,41 36,45" strokeWidth="1.5" />
        {/* Center hexagonal core */}
        <polygon
          points="32,25 38,28.5 38,35.5 32,39 26,35.5 26,28.5"
          fill="currentColor"
          fillOpacity="0.18"
          strokeWidth="1.5"
        />
      </g>
    </svg>
  );
}

function GlassVaccineVial({ width = 44 }) {
  const height = Math.round(width * 1.55);
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 98"
      fill="none"
      aria-hidden="true"
    >
      {/* Metallic Crimp Cap */}
      <rect
        x="20"
        y="5"
        width="24"
        height="10"
        rx="3"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Rubber Stopper Rim */}
      <rect x="24" y="15" width="16" height="5" fill="currentColor" fillOpacity="0.15" />
      {/* Glass Vial Body */}
      <path
        d="M24 20V26L15 35V81C15 87 19.8 92 26 92H38C44.2 92 49 87 49 81V35L40 26V20"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
        fill="white"
        fillOpacity="0.35"
      />
      {/* Liquid Meniscus & Fill */}
      <path
        d="M17.5 55C24 57.5 40 57.5 46.5 55V80.5C46.5 85 42.8 89 38 89H26C21.2 89 17.5 85 17.5 80.5V55Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      {/* Glass Specular Highlight */}
      <line x1="21" y1="39" x2="21" y2="76" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.75" />
      {/* Label & Dosage Lines */}
      <rect x="25" y="40" width="18" height="22" rx="2" fill="white" fillOpacity="0.65" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.45" />
      <line x1="28.5" y1="46" x2="39.5" y2="46" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.6" />
      <line x1="28.5" y1="51.5" x2="37" y2="51.5" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.45" />
      <line x1="28.5" y1="57" x2="34.5" y2="57" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.35" />
    </svg>
  );
}

// 18 randomized realistic falling snowflakes (negative delays start them immediately on screen)
const SNOWFLAKES = [
  { left: '3%', size: 22, duration: '14s', delay: '-2s', sway: '28px', opacity: 0.34 },
  { left: '8%', size: 36, duration: '19s', delay: '-9s', sway: '-36px', opacity: 0.26 },
  { left: '14%', size: 16, duration: '12s', delay: '-5s', sway: '22px', opacity: 0.36 },
  { left: '21%', size: 28, duration: '17s', delay: '-13s', sway: '-26px', opacity: 0.28 },
  { left: '28%', size: 18, duration: '13s', delay: '-7s', sway: '30px', opacity: 0.3 },
  { left: '35%', size: 32, duration: '21s', delay: '-16s', sway: '-32px', opacity: 0.22 },
  { left: '42%', size: 15, duration: '11s', delay: '-3s', sway: '20px', opacity: 0.32 },
  { left: '49%', size: 26, duration: '16s', delay: '-11s', sway: '-24px', opacity: 0.24 },
  { left: '56%', size: 20, duration: '14s', delay: '-6s', sway: '34px', opacity: 0.28 },
  { left: '63%', size: 38, duration: '22s', delay: '-15s', sway: '-38px', opacity: 0.24 },
  { left: '70%', size: 17, duration: '12s', delay: '-1s', sway: '24px', opacity: 0.34 },
  { left: '76%', size: 30, duration: '18s', delay: '-10s', sway: '-28px', opacity: 0.28 },
  { left: '82%', size: 24, duration: '15s', delay: '-8s', sway: '32px', opacity: 0.32 },
  { left: '88%', size: 40, duration: '23s', delay: '-18s', sway: '-40px', opacity: 0.26 },
  { left: '93%', size: 19, duration: '13s', delay: '-4s', sway: '22px', opacity: 0.35 },
  { left: '97%', size: 27, duration: '16s', delay: '-12s', sway: '-26px', opacity: 0.3 },
  { left: '11%', size: 24, duration: '15s', delay: '-14s', sway: '26px', opacity: 0.28 },
  { left: '85%', size: 15, duration: '11s', delay: '-6s', sway: '-20px', opacity: 0.36 },
];

// 7 smoothly floating vaccine vials in varied sizes
const VIALS = [
  { top: '16%', left: '2%', width: 46, rot: '-12deg', duration: '9s', delay: '0s', opacity: 0.24 },
  { top: '44%', left: '1.2%', width: 38, rot: '10deg', duration: '11s', delay: '-3s', opacity: 0.22 },
  { top: '74%', left: '3.2%', width: 50, rot: '-7deg', duration: '10s', delay: '-6s', opacity: 0.24 },
  { top: '20%', right: '2.2%', width: 42, rot: '14deg', duration: '10.5s', delay: '-2s', opacity: 0.24 },
  { top: '50%', right: '1.5%', width: 52, rot: '-10deg', duration: '9.5s', delay: '-5s', opacity: 0.22 },
  { top: '78%', right: '3%', width: 40, rot: '9deg', duration: '11.5s', delay: '-8s', opacity: 0.25 },
  { top: '86%', left: '14%', width: 34, rot: '-15deg', duration: '12s', delay: '-4s', opacity: 0.18 },
];

export default function BackgroundScene() {
  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none z-0 select-none">
      {/* Continuously Falling & Swaying Realistic Snowflakes */}
      {SNOWFLAKES.map((s, idx) => (
        <div
          key={`snow-${idx}`}
          style={{
            left: s.left,
            top: 0,
            animationDuration: s.duration,
            animationDelay: s.delay,
            '--snow-sway': s.sway,
            '--snow-opacity': s.opacity,
          }}
          className="absolute text-sky-500 animate-snowfall"
        >
          <RealisticSnowflake size={s.size} />
        </div>
      ))}

      {/* Smoothly Floating Glass Vaccine Vials */}
      {VIALS.map((v, idx) => (
        <div
          key={`vial-${idx}`}
          style={{
            top: v.top,
            left: v.left,
            right: v.right,
            opacity: v.opacity,
            animationDuration: v.duration,
            animationDelay: v.delay,
            '--vial-rot': v.rot,
          }}
          className="absolute text-blue-600 animate-vial-float"
        >
          <GlassVaccineVial width={v.width} />
        </div>
      ))}
    </div>
  );
}
