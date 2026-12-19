const PATHS = {
  activity: "M3 12h4l3-8 4 16 3-8h4",
  alert: "M12 4 2.5 20h19zM12 10v4.5M12 17.3h.01",
  arrowDown: "M12 4v15M5.5 12.5 12 19l6.5-6.5",
  arrowUp: "M12 20V5M5.5 11.5 12 5l6.5 6.5",
  calendar:
    "M6 5h12a2.5 2.5 0 0 1 2.5 2.5V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V7.5A2.5 2.5 0 0 1 6 5zM3.5 10h17M8 2.5V6M16 2.5V6",
  car: "M4 17h16v-5l-2.2-5.5A2 2 0 0 0 16 5H8a2 2 0 0 0-1.8 1.5L4 12zM4 12h16M6 17v2.5M18 17v2.5M7.5 14.5h.01M16.5 14.5h.01",
  clock: "M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19zM12 6.5V12l3.5 2",
  flag: "M5 21V4h13l-3 4.5 3 4.5H5",
  minus: "M5 12h14",
  people:
    "M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4a6.5 6.5 0 0 1 3.5 5.6",
} as const;

export type AdminIconName = keyof typeof PATHS;

export default function AdminIcon({ name, className = "size-5 stroke-2" }: { name: AdminIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`flex-none fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
