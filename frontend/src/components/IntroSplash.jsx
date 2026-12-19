import { useEffect, useState } from "react";
import { Snowflake } from "lucide-react";

export default function IntroSplash({
  headerRef,
  logoIconRef,
  logoTitleRef,
  onPhaseChange,
}) {
  // Phases: "center" -> "moving" -> "fade" -> "done"
  const [phase, setPhase] = useState("center");
  const [rects, setRects] = useState(null);

  const measureHeader = () => {
    const h = headerRef?.current?.getBoundingClientRect();
    const i = logoIconRef?.current?.getBoundingClientRect();
    const t = logoTitleRef?.current?.getBoundingClientRect();
    if (h && i && t && i.width > 0 && t.width > 0) {
      setRects({
        headerBottom: h.bottom,
        icon: { left: i.left, top: i.top, width: i.width, height: i.height },
        title: { left: t.left, top: t.top, width: t.width, height: t.height },
        vw: window.innerWidth,
        vh: window.innerHeight,
      });
    }
  };

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      setPhase("done");
      onPhaseChange?.("done");
      return;
    }

    measureHeader();
    const rafId = requestAnimationFrame(measureHeader);
    window.addEventListener("resize", measureHeader);

    // 1. Hold centered splash with moving frost glow & shine for 2.0s, then glide
    const tMove = setTimeout(() => {
      measureHeader();
      setPhase("moving");
      onPhaseChange?.("moving");
    }, 2000);

    // 2. Handoff only after 1.35s glide settles at exact translate3d(0,0,0)
    const tFade = setTimeout(() => {
      setPhase("fade");
      onPhaseChange?.("fade");
    }, 3410);

    // 3. Unmount overlay cleanly
    const tDone = setTimeout(() => {
      setPhase("done");
      onPhaseChange?.("done");
    }, 3730);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", measureHeader);
      clearTimeout(tMove);
      clearTimeout(tFade);
      clearTimeout(tDone);
    };
  }, [headerRef, logoIconRef, logoTitleRef, onPhaseChange]);

  if (phase === "done") return null;

  const isCenter = phase === "center";
  const isFading = phase === "fade";
  const glideEase = "cubic-bezier(0.16, 1, 0.3, 1)";
  const spinEase = "cubic-bezier(0.22, 1, 0.36, 1)";

  const iconStartX = rects
    ? rects.vw / 2 - (rects.icon.left + rects.icon.width / 2)
    : 0;
  const iconStartY = rects
    ? rects.vh / 2 - 46 - (rects.icon.top + rects.icon.height / 2)
    : 0;

  const titleStartX = rects
    ? rects.vw / 2 - (rects.title.left + rects.title.width / 2)
    : 0;
  const titleStartY = rects
    ? rects.vh / 2 + 40 - (rects.title.top + rects.title.height / 2)
    : 0;

  const curtainLiftBottom = rects ? Math.max(0, rects.vh - rects.headerBottom) : 0;

  return (
    <>
      <style>{`
        @keyframes vfGlowDriftA {
          0%   { transform: translate3d(-18%, -12%, 0) scale(0.95); opacity: 0.55; }
          50%  { transform: translate3d(14%, 10%, 0) scale(1.18);  opacity: 0.9; }
          100% { transform: translate3d(-10%, 6%, 0) scale(1.0);   opacity: 0.65; }
        }
        @keyframes vfGlowDriftB {
          0%   { transform: translate3d(16%, 14%, 0) scale(1.05);  opacity: 0.45; }
          50%  { transform: translate3d(-16%, -8%, 0) scale(1.22); opacity: 0.85; }
          100% { transform: translate3d(12%, -10%, 0) scale(0.95); opacity: 0.55; }
        }
        @keyframes vfShineSweep {
          0%   { transform: translate3d(-120%, 0, 0) skewX(-20deg); opacity: 0; }
          18%  { opacity: 1; }
          82%  { opacity: 1; }
          100% { transform: translate3d(160%, 0, 0) skewX(-20deg); opacity: 0; }
        }
      `}</style>

      {/* Layer 1 (z-30): Royal-Blue Curtain with moving frost glow & diagonal shine */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-30 overflow-hidden pointer-events-none bg-gradient-to-r from-blue-950 via-blue-800 to-sky-700 will-change-[clip-path,opacity] transition-opacity duration-300 ${
          isFading ? "opacity-0" : "opacity-100"
        }`}
        style={{
          clipPath: isCenter
            ? "inset(0px 0px 0px 0px)"
            : `inset(0px 0px ${curtainLiftBottom}px 0px)`,
          transition: isCenter
            ? "none"
            : `clip-path 1350ms ${glideEase}, opacity 300ms ease`,
        }}
      >
        {/* Moving Frost-Aurora Glow Orbs (fade smoothly into crisp header as curtain lifts) */}
        <div
          className="absolute inset-0 transition-opacity duration-900"
          style={{ opacity: isCenter ? 1 : 0 }}
        >
          <div
            className="absolute left-1/3 top-1/3 w-[34rem] h-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-400/25 blur-3xl"
            style={{ animation: "vfGlowDriftA 2.4s ease-in-out infinite" }}
          />
          <div
            className="absolute left-2/3 top-2/3 w-[30rem] h-[30rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-300/20 blur-3xl"
            style={{ animation: "vfGlowDriftB 2.6s ease-in-out infinite" }}
          />
          {/* Diagonal Crystalline Shine Sweep */}
          <div
            className="absolute inset-y-0 left-0 w-1/2 pointer-events-none"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, rgba(186, 230, 253, 0.16) 45%, rgba(255, 255, 255, 0.24) 50%, rgba(186, 230, 253, 0.14) 55%, transparent 100%)",
              animation: "vfShineSweep 1.95s cubic-bezier(0.25, 0.8, 0.25, 1) forwards",
            }}
          />
        </div>
      </div>

      {/* Layer 2 (z-50): Exact Pixel-Locked Flying Snowflake + "VialFreeze" */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-50 overflow-hidden pointer-events-none transition-opacity duration-300 ${
          isFading ? "opacity-0" : "opacity-100"
        }`}
      >
        {/* Soft Center Halo behind Snowflake */}
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 rounded-full bg-sky-300/25 blur-3xl transition-opacity duration-900"
          style={{ opacity: isCenter ? 1 : 0 }}
        />

        {rects && (
          <>
            {/* Flying Frosted Badge: glides to exact (0, 0, 0) header icon pixel */}
            <div
              className="fixed p-3 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 shadow-inner flex items-center justify-center will-change-transform"
              style={{
                left: `${rects.icon.left}px`,
                top: `${rects.icon.top}px`,
                width: `${rects.icon.width}px`,
                height: `${rects.icon.height}px`,
                backfaceVisibility: "hidden",
                transform: isCenter
                  ? `translate3d(${iconStartX}px, ${iconStartY}px, 0) scale(1.75)`
                  : "translate3d(0px, 0px, 0) scale(1)",
                transition: isCenter ? "none" : `transform 1350ms ${glideEase}`,
              }}
            >
              {/* Inner Snowflake: buttery smooth ANTICLOCKWISE (-360deg) spin */}
              <div
                className="flex items-center justify-center will-change-transform"
                style={{
                  backfaceVisibility: "hidden",
                  transform: isCenter ? "rotate(0deg)" : "rotate(-360deg)",
                  transition: isCenter ? "none" : `transform 1350ms ${spinEase}`,
                }}
              >
                <Snowflake
                  className="w-8 h-8 text-sky-100"
                  shapeRendering="geometricPrecision"
                />
              </div>
            </div>

            {/* Flying "VialFreeze" <h1>: exact tag & dimensions as real header <h1> */}
            <h1
              className="fixed m-0 inline-block text-3xl sm:text-4xl font-bold tracking-tight text-white whitespace-nowrap will-change-transform"
              style={{
                left: `${rects.title.left}px`,
                top: `${rects.title.top}px`,
                width: `${rects.title.width}px`,
                height: `${rects.title.height}px`,
                backfaceVisibility: "hidden",
                transform: isCenter
                  ? `translate3d(${titleStartX}px, ${titleStartY}px, 0) scale(1.25)`
                  : "translate3d(0px, 0px, 0) scale(1)",
                transition: isCenter ? "none" : `transform 1350ms ${glideEase}`,
              }}
            >
              VialFreeze
            </h1>
          </>
        )}
      </div>
    </>
  );
}
