import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Privacy Policy - Odometry",
  description: "How Odometry collects, uses, shares, and deletes your data.",
};

const LAST_UPDATED = "December 22, 2026";
const CONTACT_EMAIL = "privacy@odometry.app";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3">
      <h2 className="text-[18px] font-bold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Mail() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline underline-offset-2">
      {CONTACT_EMAIL}
    </a>
  );
}

const PROVIDERS = [
  {
    name: "OpenAI",
    purpose:
      "Reads odometer photos and earnings screenshots, and writes AI trend insights. Receives the image you submit, or your shift history and name for insights.",
  },
  {
    name: "Stripe",
    purpose:
      "Processes subscription payments. Receives your name and email; you give your card details to Stripe directly.",
  },
  {
    name: "Apple",
    purpose:
      "Processes subscriptions bought in the iOS app. Apple handles your payment details and tells us about your subscription's status and charges.",
  },
  {
    name: "Resend",
    purpose: "Sends verification and password reset emails. Receives your email address.",
  },
  {
    name: "Vercel",
    purpose: "Hosts the website and API. Processes every request, including your IP address.",
  },
  {
    name: "Neon",
    purpose: "Hosts the database that stores your account and shift data.",
  },
  {
    name: "Slack",
    purpose: "Receives internal error alerts, which contain technical error details.",
  },
];

export default function PrivacyPage() {
  return (
    <>
      <header className="nav-bar">
        <div className="wrap">
          <Link href="/" className="brand">
            <span className="mark">
              <Image src="/icons/icon-192x192.png" alt="" width={30} height={30} />
            </span>
            Odometry
          </Link>
        </div>
      </header>

      <article className="mx-auto max-w-[720px] space-y-10 px-6 py-12 text-[15px] leading-relaxed text-text-secondary">
        <div className="space-y-2">
          <h1 className="text-[32px] font-extrabold tracking-tight text-foreground">Privacy Policy</h1>
          <p className="text-[13px] text-muted">
            Effective and last updated {LAST_UPDATED}
          </p>
          <p>
            Odometry is an app for gig drivers to log shifts and see their earnings across
            Uber, Lyft, and DoorDash. It is operated by Duncan Gichuru in Canada (&ldquo;we&rdquo;,
            &ldquo;us&rdquo;). This policy explains what we collect through the Odometry website
            (odometry.app) and iOS app, why, who we share it with, and how to delete it.
          </p>
          <p className="rounded-lg border border-border bg-surface p-4">
            <strong className="text-foreground">The short version:</strong>{" "}we collect what the
            app needs to track your shifts and bill your subscription, plus basic records of how
            Odometry is used so we can fix problems and improve it. We keep those records
            ourselves, and you can turn them off for your account. We don&rsquo;t sell your data, show ads, use
            third-party analytics tools, or track you across other apps and websites. You can
            delete your account and all of its data at any time from the Profile screen.
          </p>
        </div>

        <Section id="collect" title="1. Information we collect">
          <p>
            <strong className="text-foreground">Account information.</strong> Your name, email
            address, and password when you sign up. We store only a one-way hash of your
            password, never the password itself. We also store your currency and distance unit
            preferences and when you verified your email.
          </p>
          <p>
            <strong className="text-foreground">Shift data you enter.</strong> For each shift:
            the date, platform (Uber, Lyft, or DoorDash), start and end times, amount earned,
            trips completed, starting and ending odometer readings, distance driven, and whether
            you entered it by hand, from a screenshot, or from odometer photos. While a shift is
            in progress, we store its odometer readings and the time each reading was taken.
          </p>
          <p>
            <strong className="text-foreground">Photos and screenshots.</strong>{" "}When you
            photograph your odometer or upload an earnings screenshot, the image goes to our
            server and on to OpenAI to read the numbers. We keep only the numbers it reads, never
            the image. Shift times come from our server&rsquo;s clock when the photo is
            processed, not from your device or the photo&rsquo;s metadata. Odometry does not
            collect your location.
          </p>
          <p>
            <strong className="text-foreground">AI insights.</strong> When you ask for trend
            insights, we save the advice that is generated so it can be shown on the Trends
            page.
          </p>
          <p>
            <strong className="text-foreground">Subscription information.</strong> Your trial end
            date, subscription status, renewal date, and the customer, subscription, and
            transaction IDs that Stripe or Apple gives us. We also keep a history of changes to
            your subscription, such as when it started, renewed, failed to renew, or ended, and
            the amounts charged. We never see or store your full card number.
          </p>
          <p>
            <strong className="text-foreground">Technical information.</strong> Our hosting
            provider records standard server logs, including your IP address, browser or device
            type, and the pages or endpoints you requested. We use these logs only to run,
            secure, and debug the service.
          </p>
          <p>
            <strong className="text-foreground">AI request records.</strong>{" "}For each AI request,
            we record the day, the type of request, whether it worked, how long it took, and what
            it cost. These records don&rsquo;t contain your name, account ID, photos, or shift
            details. We delete them after about 90 days and keep only daily totals.
          </p>
          <p>
            <strong className="text-foreground">Error records.</strong>{" "}When something goes
            wrong, we add to a daily count of that type of error. These counts don&rsquo;t contain
            your name, email, account ID, or shift details.
          </p>
          <p>
            <strong className="text-foreground">Usage records.</strong>{" "}We record whether you use
            the website or the iOS app, the iOS app&rsquo;s version and when it opens, which pages of the website are
            opened, whether the website is installed as an app, whether the camera starts, and the
            result of actions such as signing up, reading a photo or screenshot, starting or ending a shift, saving a shift,
            asking for insights, exporting, or starting a checkout. We also record whether you
            changed a value the AI read, but not the value itself. When you are signed in, these
            records are linked to your account. They never include your earnings, odometer
            readings, photos, or location. We delete them after 13 months.
          </p>
          <p>
            <strong className="text-foreground">Website visits.</strong>{" "}We record pages opened
            on the website even if you are signed out. On the first page of a visit, we also record
            the name of the website that referred you and any campaign name in the link. A random
            number groups the pages of one visit. It isn&rsquo;t saved on your device, and it is
            replaced when you close or reload the page. If you sign up or sign in during a visit,
            that number connects the pages you opened beforehand to your account.
          </p>
          <p>
            You can turn off usage records for your account at any time in{" "}
            <strong className="text-foreground">Profile &rarr; Usage records</strong>. That covers
            what you do while signed in. Pages opened while signed out are still counted, without
            your name or account.
          </p>
        </Section>

        <Section id="device" title="2. Device permissions and storage">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="text-foreground">Camera (iOS app and website):</strong> used
              only when you choose to photograph your odometer. You can turn it off in your
              device settings and still enter shifts by hand.
            </li>
            <li>
              <strong className="text-foreground">Photos (iOS app):</strong> the system photo
              picker gives Odometry only the screenshot you choose. We can&rsquo;t see the rest
              of your photo library.
            </li>
            <li>
              <strong className="text-foreground">Sign-in tokens:</strong> the iOS app stores
              them in the iOS Keychain. The website uses a secure cookie that keeps you signed
              in. These are required for the app to work.
            </li>
            <li>
              <strong className="text-foreground">Local preferences (website):</strong> your
              browser stores your light or dark theme choice, whether you dismissed the
              &ldquo;install app&rdquo; banner, and an offline cache of app files. None of this is
              sent to us.
            </li>
          </ul>
        </Section>

        <Section id="use" title="3. How we use your information">
          <ul className="list-disc space-y-2 pl-5">
            <li>To provide the app: storing your shifts and calculating your totals, trends, and exports.</li>
            <li>To read odometer photos and earnings screenshots, so you don&rsquo;t have to type.</li>
            <li>To generate AI trend insights, only when you ask for them.</li>
            <li>To create and secure your account, verify your email, and reset your password.</li>
            <li>To run your free trial, process subscription payments, and decide whether you have access.</li>
            <li>To find and fix errors and protect the service from abuse.</li>
            <li>
              To understand how Odometry is used, through totals such as how many accounts are
              created or deleted, how many subscriptions start or end, and how often photos are
              read successfully.
            </li>
            <li>
              To understand how people use Odometry, such as which features are used and where
              people get stuck, so we can improve it. This uses the usage records described above.
            </li>
          </ul>
          <p>
            We do not use your data for advertising, sell it, or share it for cross-context
            behavioral advertising. We do not use it to profile you for anyone else.
          </p>
        </Section>

        <Section id="share" title="4. Who we share it with">
          <p>
            We share data only with the service providers below, and only what each one needs
            to do its job for us. Each one is bound by its own terms and privacy commitments to
            protect your data at least as well as this policy does.
          </p>
          <div className="overflow-hidden rounded-lg border border-border">
            {PROVIDERS.map((p) => (
              <div key={p.name} className="border-b border-border bg-surface p-4 last:border-b-0">
                <p className="font-semibold text-foreground">{p.name}</p>
                <p className="text-[14px]">{p.purpose}</p>
              </div>
            ))}
          </div>
          <p>
            Under OpenAI&rsquo;s API terms, data we send it is not used to train its models. It
            may be kept for up to 30 days to monitor for abuse, then deleted.
          </p>
          <p>
            We may also disclose information if the law requires it, to protect anyone&rsquo;s
            rights or safety, or as part of a sale or transfer of Odometry. If Odometry is
            transferred, the new owner must follow this policy.
          </p>
        </Section>

        <Section id="transfers" title="5. Where your data is stored">
          <p>
            Our service providers store and process data in the United States and possibly
            other countries. That means it may be subject to the laws of those countries,
            including lawful access by their authorities. We choose providers that protect
            personal information to a standard comparable to Canadian law.
          </p>
        </Section>

        <Section id="retention" title="6. How long we keep it, and deleting your account">
          <p>
            We keep your account and shift data until you delete it. Deleting a shift removes it
            immediately. Cancelled in-progress shifts stay in your account until you delete the
            account. Usage records are deleted after 13 months. Records of pages opened while
            signed out aren&rsquo;t part of your account, so they stay for those 13 months even if
            you delete it, with nothing left that connects them to you.
          </p>
          <p>
            <strong className="text-foreground">To delete your account,</strong> go to{" "}
            <strong className="text-foreground">Profile &rarr; Delete account</strong> in the iOS
            app or on the website, or email <Mail />. Deletion is permanent. It immediately
            removes your profile, shifts, in-progress shifts, insights, usage records, subscription
            history, and sign-in data from our database. It also deletes your Stripe customer record, which
            cancels any active Stripe subscription. It does not cancel an App Store subscription.
            Cancel that in your iPhone&rsquo;s settings first. Copies in our database
            provider&rsquo;s backups expire within 30 days. Stripe may keep payment records for
            as long as financial and tax laws require.
          </p>
          <p>
            We keep totals, such as how many accounts were deleted in a month, the month they
            signed up, and their subscription status. We also keep monthly totals of
            subscriptions that started, ended (with the general reason), had a failed payment, or
            recovered from one. These totals don&rsquo;t contain your name, email, or account ID.
          </p>
          <p>
            You can download all of your shifts at any time as a CSV or PDF from the Export page.
          </p>
        </Section>

        <Section id="rights" title="7. Your rights and choices">
          <p>
            Under Canada&rsquo;s Personal Information Protection and Electronic Documents Act
            (PIPEDA), and similar laws where you live, you can:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Ask to see the personal information we hold about you.</li>
            <li>Correct it. Most of it you can edit yourself in the app.</li>
            <li>Get a copy of it. The Export page covers your shifts.</li>
            <li>Delete it, as described above.</li>
            <li>
              Turn off usage records in Profile. The app works the same either way, and we stop
              recording what you do while signed in from that moment.
            </li>
            <li>Withdraw your consent. Doing so may mean we can no longer provide the service.</li>
          </ul>
          <p>
            Email <Mail /> for anything you can&rsquo;t do in the app. We&rsquo;ll respond
            within 30 days and may need to confirm your identity first. If you&rsquo;re not
            satisfied with our answer, you can complain to the{" "}
            <a
              href="https://www.priv.gc.ca"
              className="text-accent underline underline-offset-2"
              rel="noopener noreferrer"
              target="_blank"
            >
              Office of the Privacy Commissioner of Canada
            </a>{" "}
            or your local data protection authority.
          </p>
        </Section>

        <Section id="security" title="8. Security">
          <p>
            All traffic is encrypted with HTTPS. Passwords are stored as one-way hashes. API keys
            and other secrets stay on our servers, and every request for your data is checked
            against your signed-in account. No system is perfectly secure, so if we learn of a
            breach that puts you at real risk of significant harm, we will notify you and the
            Privacy Commissioner as Canadian law requires.
          </p>
        </Section>

        <Section id="children" title="9. Age requirement">
          <p>
            You must be 18 or older to use Odometry. We do not knowingly collect information from
            anyone under 18. If you believe a minor has created an account, email <Mail /> and we
            will delete it.
          </p>
        </Section>

        <Section id="changes" title="10. Changes to this policy">
          <p>
            If we change this policy, we&rsquo;ll post the new version here and update the date
            at the top. If a change materially affects how we use your data, we&rsquo;ll email you
            before it takes effect.
          </p>
        </Section>

        <Section id="contact" title="11. Contact">
          <p>
            Questions or requests about your privacy: <Mail />. Duncan Gichuru is responsible for
            Odometry&rsquo;s privacy practices.
          </p>
        </Section>

        <p className="border-t border-border pt-6 text-[13px] text-muted">
          <Link href="/" className="underline underline-offset-2">
            Back to Odometry
          </Link>
        </p>
      </article>
    </>
  );
}
