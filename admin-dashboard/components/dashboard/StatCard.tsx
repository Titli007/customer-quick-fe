interface StatCardProps {
  label: string;
  value: string;
  change: string;
  tone?: "indigo" | "emerald" | "amber" | "slate";
}

const TONE_MAP = {
  indigo: "bg-indigo-50 text-indigo-700",
  emerald: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  slate: "bg-slate-100 text-slate-700",
};

export default function StatCard({
  label,
  value,
  change,
  tone = "indigo",
}: StatCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300/90">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <p className="text-2xl font-semibold tracking-tight text-slate-900">
          {value}
        </p>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE_MAP[tone]}`}
        >
          {change}
        </span>
      </div>
    </div>
  );
}

