import Image from "next/image";
import AdminTabs from "@/components/admin/AdminTabs";
import ThemeSwitch from "@/components/admin/ThemeSwitch";

export default function AdminHeader({ onSwitchTheme }: { onSwitchTheme: () => void }) {
  return (
    <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-full bg-surface py-3 pr-4 pl-5 shadow-md max-[67.5em]:grid-cols-[1fr_auto] max-[67.5em]:rounded-[28px] max-[42.5em]:gap-3 max-[42.5em]:p-3">
      <div className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[-0.02em]">
        <Image src="/icons/icon-96x96.png" alt="" width={32} height={32} className="rounded-[9px]" />
        Odometry
      </div>
      <AdminTabs />
      <ThemeSwitch onSwitch={onSwitchTheme} />
    </header>
  );
}
