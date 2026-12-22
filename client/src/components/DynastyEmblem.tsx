import { ArrowUpRight } from "lucide-react";
import { NavSection } from "../types";

/**
 * Original Cloud Dynasty geometric celestial emblem.
 * Minimal line-work representing sovereignty, precision, and infinity.
 */
export function DynastyEmblem({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle
        cx="24"
        cy="24"
        r="20"
        stroke="#AAB7C8"
        strokeOpacity="0.32"
        strokeWidth="0.9"
      />
      <g className="cd-emblem-orbit">
        <ellipse
          cx="24"
          cy="24"
          rx="18"
          ry="8.5"
          stroke="#D9E0E8"
          strokeOpacity="0.58"
          strokeWidth="1"
          transform="rotate(-24 24 24)"
        />
        <circle cx="39.5" cy="17.2" r="1.6" fill="#C8A96B" />
      </g>
      <path
        d="M24 10L34 24L24 38L14 24L24 10Z"
        stroke="#F4F3EF"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M14 24H34"
        stroke="#C8A96B"
        strokeOpacity="0.72"
        strokeWidth="0.9"
      />
      <circle cx="24" cy="24" r="2.2" fill="#C8A96B" />
    </svg>
  );
}

/**
 * Signature Cloud Dynasty Light Realm contrast band (Pillar 05).
 */
export function LightRealmBanner({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  return (
    <section className="cd-light-realm p-7 sm:p-9 lg:p-11 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
      <div className="max-w-2xl">
        <div className="cd-micro text-[11px] font-medium text-[#315D91]">
          A Different Dimension · 05
        </div>
        <h2 className="cd-heading mt-3 text-3xl sm:text-4xl font-medium leading-[1.1] text-[#030509]">
          Not everything extraordinary lives in darkness.{" "}
          <span className="cd-display italic text-[#315D91]">
            Some things are born in light.
          </span>
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[#334155]">
          A space dedicated to clarity, profitability intelligence, and deterministic scenario
          modeling—where every margin decision rests on verified decimal truth.
        </p>
      </div>
      <button
        type="button"
        onClick={() => onNavigate("intelligence")}
        className="inline-flex items-center gap-2 px-5 py-2.5 text-xs cd-micro font-medium border border-[#030509] text-[#030509] rounded-[10px] hover:bg-[#030509] hover:text-[#F4F3EF] transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        Discover the Vision
        <ArrowUpRight className="w-3.5 h-3.5" />
      </button>
    </section>
  );
}

/**
 * Monumental Cloud Dynasty brand signature footer.
 */
export function DynastyManifestoFooter() {
  return (
    <footer className="mt-14 pt-10 pb-8 border-t border-[#252F3D] no-print">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="cd-micro text-[10px] text-[#C8A96B]">
            The Dynasty Manifesto · Beyond Boundaries. Beyond Time.
          </div>
          <div className="cd-heading mt-2 text-4xl sm:text-5xl lg:text-6xl font-normal tracking-[0.06em] text-[#D9E0E8]/90 leading-none select-none">
            CLOUD DYNASTY
          </div>
          <p className="mt-3 cd-micro text-[10px] text-[#929CAB]">
            Built on Vision · United by Purpose · Defined by Infinity
          </p>
        </div>
        <div className="text-left md:text-right space-y-1">
          <p className="cd-display italic text-lg text-[#D9E0E8]">
            Infinite Possibilities, One Eternal Dynasty.
          </p>
          <p className="text-xs text-[#929CAB]">
            MarginGuard Enterprise Reconciliation · Precision Financial Sovereignty
          </p>
        </div>
      </div>
    </footer>
  );
}
