import AdminCard from "@/components/admin/AdminCard";
import AdminIcon from "@/components/admin/AdminIcon";

const VENDORS = [
  {
    name: "App Store Connect",
    check: "Downloads, proceeds, subscriptions, and app crashes",
    href: "https://appstoreconnect.apple.com/",
  },
  {
    name: "Stripe",
    check: "Net revenue, fees, refunds, disputes, and failed payments",
    href: "https://dashboard.stripe.com/",
  },
  {
    name: "OpenAI",
    check: "Billed spend, to compare with the AI cost estimate on the Usage tab",
    href: "https://platform.openai.com/usage",
  },
  {
    name: "Vercel",
    check: "Failed requests, slow routes, and recent logs",
    // /dashboard returns a 404 when signed out.
    href: "https://vercel.com/login",
  },
  {
    name: "Resend",
    check: "Bounced, failed, or delayed verification and password reset emails",
    href: "https://resend.com/emails",
  },
];

export default function VendorLinksCard() {
  return (
    <AdminCard title="Other dashboards" subtitle="Figures kept outside Odometry" icon="grid">
      <ul className="grid gap-2">
        {VENDORS.map(({ name, check, href }) => (
          <li key={name}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-full bg-surface-raised py-2.5 pr-3.5 pl-5 transition-colors hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="min-w-0">
                <strong className="block leading-[1.3] font-semibold">{name}</strong>
                <small className="text-[13px] text-muted">{check}</small>
                <span className="sr-only"> (opens in a new tab)</span>
              </span>
              <AdminIcon name="external" className="ml-auto size-[18px] stroke-2 text-muted" />
            </a>
          </li>
        ))}
      </ul>
    </AdminCard>
  );
}
