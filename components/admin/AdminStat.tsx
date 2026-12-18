interface AdminStatProps {
  label: string;
  value: string;
  detail?: string;
}

export default function AdminStat({ label, value, detail }: AdminStatProps) {
  return (
    <div className="rounded-md border border-border bg-surface px-4 py-3.5 shadow-sm">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tracking-tight">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-muted">{detail}</p>}
    </div>
  );
}
