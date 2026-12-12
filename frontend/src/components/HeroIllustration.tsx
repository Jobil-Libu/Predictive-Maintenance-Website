export function HeroIllustration() {
  return (
    <svg
      viewBox="0 0 420 260"
      className="h-full w-full select-none"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="bgGlow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#dbeafe" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#93c5fd" stopOpacity="0.25" />
        </linearGradient>
        <linearGradient id="armMetal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1e40af" />
          <stop offset="100%" stopColor="#3b82f6" />
        </linearGradient>
        <linearGradient id="armLight" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>

      {/* Factory silhouette backdrop */}
      <rect x="35" y="130" width="42" height="110" rx="4" fill="#cbd5e1" fillOpacity="0.35" />
      <rect x="86" y="105" width="34" height="135" rx="4" fill="#cbd5e1" fillOpacity="0.28" />
      <rect x="315" y="95" width="46" height="145" rx="4" fill="#cbd5e1" fillOpacity="0.32" />
      <rect x="370" y="125" width="32" height="115" rx="4" fill="#cbd5e1" fillOpacity="0.25" />

      {/* CNC / Sensor machine block */}
      <rect x="120" y="182" width="130" height="52" rx="8" fill="#1e3a8a" fillOpacity="0.88" />
      <rect x="132" y="194" width="68" height="28" rx="4" fill="#0f172a" />
      <path d="M140 208 H154 L160 200 L168 216 L176 204 L184 208 H194" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="222" cy="204" r="7" fill="#38bdf8" />
      <circle cx="222" cy="204" r="3" fill="#e0f2fe" />

      {/* Robotic arm base */}
      <rect x="268" y="218" width="96" height="20" rx="6" fill="#0f2f66" />
      <rect x="288" y="196" width="56" height="24" rx="6" fill="url(#armMetal)" />

      {/* Lower arm */}
      <path d="M316 196 L278 112" stroke="url(#armMetal)" strokeWidth="24" strokeLinecap="round" />
      <path d="M316 196 L278 112" stroke="#93c5fd" strokeWidth="6" strokeLinecap="round" strokeOpacity="0.45" />

      {/* Upper arm */}
      <path d="M278 112 L198 128" stroke="url(#armLight)" strokeWidth="18" strokeLinecap="round" />

      {/* Joints */}
      <circle cx="316" cy="196" r="14" fill="#0f2f66" stroke="#93c5fd" strokeWidth="3" />
      <circle cx="278" cy="112" r="16" fill="#0f2f66" stroke="#bfdbfe" strokeWidth="3" />
      <circle cx="278" cy="112" r="5" fill="#38bdf8" />

      {/* End-effector gripper */}
      <circle cx="196" cy="129" r="11" fill="#1e3a8a" stroke="#bfdbfe" strokeWidth="2.5" />
      <path d="M192 140 L184 168" stroke="#1d4ed8" strokeWidth="5" strokeLinecap="round" />
      <path d="M200 140 L206 168" stroke="#1d4ed8" strokeWidth="5" strokeLinecap="round" />

      {/* Telemetry signal rings */}
      <circle cx="195" cy="174" r="12" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="3 3" />
      <circle cx="195" cy="174" r="22" stroke="#60a5fa" strokeWidth="1" strokeOpacity="0.5" strokeDasharray="4 4" />
    </svg>
  );
}
