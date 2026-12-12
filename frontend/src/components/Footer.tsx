import { Info } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-6 rounded-2xl border border-white/10 bg-[#0f182a]/75 px-4 py-3 text-xs text-slate-300 shadow-lg backdrop-blur-md">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 shrink-0 text-[#5ad1ff]" />
          <span>
            This project uses synthetic data. Please verify all recommendations with a qualified
            technician.
          </span>
        </div>
        <div className="font-medium text-slate-400 sm:text-right">
          Team: Jobil Luke Libu, Jisha Franklin, Anjima S M, Sruthy M S
        </div>
      </div>
    </footer>
  );
}
