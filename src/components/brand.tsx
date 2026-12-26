import { Bot, Clock3, type LucideIcon, PencilLine, Star } from "lucide-react";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 text-xl font-black tracking-tight ${light ? "text-white" : "text-ink"}`}>
      <span aria-hidden className="flex size-9 items-center justify-center rounded-xl bg-linear-to-br from-[#ff8e32] to-[#ff5263] text-white">
        <Bot className="size-5" />
      </span>
      Kizbo
    </span>
  );
}

const LEVELS: Record<string, [string, string]> = {
  easy: ["Easy", "bg-leaf-wash text-leaf"],
  medium: ["Medium", "bg-amber-wash text-amber"],
  hard: ["Hard", "bg-coral-wash text-coral"],
  mixed: ["Mixed", "bg-violet-wash text-violet"],
};
export function Level({ level }: { level: string }) {
  const [label, look] = LEVELS[level] ?? [level, "bg-wash text-soft"];
  return <span className={`chip ${look}`}>{label}</span>;
}

export function Status({ status }: { status: string }) {
  return status === "published" ? (
    <span className="chip bg-leaf-wash text-leaf">Published</span>
  ) : (
    <span className="chip bg-wash text-soft">Draft</span>
  );
}

/** The curved white edge under a purple panel. */
export function Wave() {
  return (
    <svg aria-hidden viewBox="0 0 1440 70" preserveAspectRatio="none" className="block h-8 w-full text-page sm:h-14">
      <path fill="currentColor" d="M0 42C220 6 420 4 700 34s500 40 740-6v42H0z" />
    </svg>
  );
}

function Badge({ icon: Icon, className }: { icon: LucideIcon; className: string }) {
  return (
    <span className={`absolute flex size-14 items-center justify-center rounded-full bg-linear-to-br from-[#ffb02e] to-[#f0621a] text-white shadow-lift ${className}`}>
      <Icon className="size-7" />
    </span>
  );
}

/** A robot at its screen. Decoration only. */
export function RobotScene() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md">
      <svg viewBox="0 0 400 300" className="w-full">
        <ellipse cx="200" cy="280" rx="160" ry="14" fill="#000" opacity=".18" />
        <path d="M200 40V18" stroke="#ffb02e" strokeWidth="6" strokeLinecap="round" />
        <circle cx="200" cy="14" r="9" fill="#ffb02e" />
        <rect x="118" y="40" width="164" height="112" rx="36" fill="#fff" />
        <rect x="136" y="60" width="128" height="72" rx="26" fill="#2a1a4f" />
        <circle cx="172" cy="92" r="11" fill="#7fe3ff" />
        <circle cx="228" cy="92" r="11" fill="#7fe3ff" />
        <path d="M184 112q16 12 32 0" stroke="#7fe3ff" strokeWidth="5" fill="none" strokeLinecap="round" />
        <rect x="102" y="76" width="16" height="38" rx="8" fill="#debfe2" />
        <rect x="282" y="76" width="16" height="38" rx="8" fill="#debfe2" />
        <path d="M150 162h100a24 24 0 0 1 24 24v84H126v-84a24 24 0 0 1 24-24z" fill="#efe4f4" />
        <rect x="70" y="186" width="260" height="92" rx="14" fill="#2a1a4f" />
        <rect x="70" y="186" width="260" height="92" rx="14" fill="none" stroke="#fff" strokeWidth="5" />
        <g strokeWidth="7" strokeLinecap="round">
          <path d="M94 210h40" stroke="#ff8e8e" />
          <path d="M110 230h64M186 230h34" stroke="#7fe3ff" />
          <path d="M110 250h30" stroke="#ffb02e" />
          <path d="M152 250h84" stroke="#c9b6ff" />
          <path d="M148 210h22" stroke="#c9b6ff" />
        </g>
        <circle cx="296" cy="236" r="19" fill="#22a565" />
        <path d="m287 236 7 7 12-14" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <Badge icon={PencilLine} className="top-4 left-2" />
      <Badge icon={Star} className="top-0 right-6" />
      <Badge icon={Clock3} className="top-32 -right-1" />
    </div>
  );
}
