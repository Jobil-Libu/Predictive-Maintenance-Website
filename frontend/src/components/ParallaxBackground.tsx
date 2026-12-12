import { useEffect, useRef } from "react";

export function ParallaxBackground() {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const gearsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) return;

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let scrollY = window.scrollY;
    let rafId = 0;

    const handleMouseMove = (e: MouseEvent) => {
      targetX = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      targetY = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    };
    const handleScroll = () => {
      scrollY = window.scrollY;
    };

    const tick = () => {
      currentX += (targetX - currentX) * 0.07;
      currentY += (targetY - currentY) * 0.07;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${currentX * 10}px, ${currentY * 10}px, 0)`;
      }
      if (gridRef.current) {
        gridRef.current.style.transform = `translate3d(${currentX * 16}px, ${currentY * 14 - scrollY * 0.04}px, 0)`;
      }
      if (gearsRef.current) {
        gearsRef.current.style.transform = `translate3d(${currentX * 26}px, ${currentY * 20 - scrollY * 0.08}px, 0)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("scroll", handleScroll);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0b1220] select-none"
    >
      {/* Layer 1: Gradient Glows */}
      <div ref={glowRef} className="absolute -inset-12 will-change-transform">
        <div className="absolute -left-24 -top-24 h-[460px] w-[460px] rounded-full bg-[#5ad1ff]/10 blur-[120px]" />
        <div className="absolute -bottom-24 right-0 h-[520px] w-[520px] rounded-full bg-blue-600/15 blur-[140px]" />
      </div>

      {/* Layer 2: Fine Grid */}
      <div ref={gridRef} className="absolute -inset-8 opacity-35 will-change-transform">
        <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="navy-grid" width="44" height="44" patternUnits="userSpaceOnUse">
              <path
                d="M 44 0 L 0 0 0 44"
                fill="none"
                stroke="#5ad1ff"
                strokeWidth="0.5"
                strokeOpacity="0.18"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#navy-grid)" />
        </svg>
      </div>

      {/* Layer 3: Floating Gear Silhouettes */}
      <div ref={gearsRef} className="absolute -inset-8 opacity-15 will-change-transform">
        <svg className="h-full w-full" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <g fill="none" stroke="#5ad1ff" strokeWidth="1.5">
            <circle cx="1230" cy="170" r="90" strokeDasharray="16 12" />
            <circle cx="1230" cy="170" r="54" />
            <circle cx="1100" cy="270" r="52" strokeDasharray="12 10" />
            <circle cx="140" cy="700" r="78" strokeDasharray="14 10" />
            <circle cx="140" cy="700" r="42" />
          </g>
        </svg>
      </div>
    </div>
  );
}
