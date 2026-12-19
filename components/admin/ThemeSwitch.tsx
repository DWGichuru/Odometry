const ICON = "size-5 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]";

export default function ThemeSwitch({ onSwitch }: { onSwitch: () => void }) {
  return (
    <button
      type="button"
      onClick={onSwitch}
      aria-label="Switch between light and dark"
      className="grid size-11 cursor-pointer place-items-center justify-self-end rounded-full bg-surface-raised text-foreground transition-[background-color] hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`${ICON} admin-dark:hidden`}>
        <path d="M20.5 14A8.5 8.5 0 1 1 10 3.5 7 7 0 0 0 20.5 14z" />
      </svg>
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`${ICON} hidden admin-dark:block`}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
      </svg>
    </button>
  );
}
