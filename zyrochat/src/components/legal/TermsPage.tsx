import { ArrowLeft, Printer, FileText } from "lucide-react";

const SECTIONS = [
  {
    id: "introduction",
    title: "1. Introduction",
    body: "Welcome to ZyroChat. These Terms and Conditions govern your access to and use of the ZyroChat web application, AI workspace, and related services operated by [PLACEHOLDER: Company Legal Name].",
  },
  {
    id: "acceptance",
    title: "2. Acceptance of Terms",
    body: "By creating an account, checking the acceptance box during registration, or using ZyroChat, you agree to be bound by these Terms. If you do not agree, do not access or use the service.",
  },
  {
    id: "registration",
    title: "3. Account Registration",
    body: "You must provide accurate registration details, verify your email address when required, and maintain the confidentiality of your password and two-factor authentication credentials.",
  },
  {
    id: "responsibilities",
    title: "4. User Responsibilities",
    body: "You are responsible for all activity occurring under your account, for securing your devices, and for promptly notifying support if you suspect unauthorized access.",
  },
  {
    id: "acceptable-use",
    title: "5. Acceptable Use Policy",
    body: "You agree not to misuse ZyroChat, attempt unauthorized access to administrative APIs or other users' data, bypass rate limits, distribute malware, or use the service for unlawful activity.",
  },
  {
    id: "ai-content",
    title: "6. AI-Generated Content",
    body: "AI outputs are generated probabilistically by configured language and image models and may contain inaccuracies. You are responsible for reviewing and verifying AI-generated content before relying on it.",
  },
  {
    id: "user-content",
    title: "7. User Content and Uploaded Files",
    body: "You retain ownership of the prompts, files, and projects you upload or create in your isolated user workspace. ZyroChat processes your content solely to provide the requested workspace features.",
  },
  {
    id: "intellectual-property",
    title: "8. Intellectual Property",
    body: "All ZyroChat software, branding, interface design, and documentation remain the intellectual property of [PLACEHOLDER: Company Legal Name] and its licensors.",
  },
  {
    id: "payments",
    title: "9. Subscription and Payments",
    body: "Where paid plans or usage tiers are offered in the future, applicable pricing, billing cycles, and refund policies will be presented prior to purchase [PLACEHOLDER: Billing & Refund Policy URL].",
  },
  {
    id: "suspension",
    title: "10. Account Suspension and Termination",
    body: "Administrators may suspend or terminate accounts that violate these Terms or pose a security risk. Active sessions are revoked upon suspension and an email notice is sent to the registered address.",
  },
  {
    id: "privacy",
    title: "11. Privacy and Data Handling",
    body: "User conversations, files, and preferences are isolated per authenticated account. Essential cookies are used for session and CSRF security; optional cookies require explicit user consent.",
  },
  {
    id: "security",
    title: "12. Security",
    body: "ZyroChat uses cryptographic password hashing, HttpOnly session cookies, CSRF tokens, optional TOTP two-factor authentication, and role-based access control to protect your account.",
  },
  {
    id: "third-party",
    title: "13. Third-Party Services",
    body: "Certain AI model inference, search, or SMTP email delivery features rely on configured third-party providers. Their availability and terms are governed by those respective providers.",
  },
  {
    id: "availability",
    title: "14. Service Availability",
    body: "ZyroChat is provided on an as-available basis. Maintenance, database restarts, or upstream provider outages may temporarily affect availability [PLACEHOLDER: SLA / Uptime Terms].",
  },
  {
    id: "liability",
    title: "15. Limitation of Liability",
    body: "To the maximum extent permitted by applicable law, [PLACEHOLDER: Company Legal Name] shall not be liable for indirect, incidental, or consequential damages arising from use of the service.",
  },
  {
    id: "changes",
    title: "16. Changes to Terms",
    body: "We may update these Terms periodically. Material updates will update the Last Updated date and version identifier recorded during registration.",
  },
  {
    id: "contact",
    title: "17. Contact Information",
    body: "For questions regarding these Terms or account notices, contact [PLACEHOLDER: Legal Contact Email / Mailing Address].",
  },
];

export default function TermsPage({ onBack }: { onBack: () => void }) {
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-200 print:bg-white print:text-black">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4 print:hidden">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft size={14} />
            Back to Website
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <Printer size={14} />
            Print Terms
          </button>
        </div>

        <header className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-cyan-400">
            <FileText size={14} />
            Legal & Compliance
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white print:text-black">
            ZyroChat Terms & Conditions
          </h1>
          <p className="text-xs text-slate-400">
            Version: <span className="font-mono">2026-12-01</span> • Last Updated: December 1, 2026
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <aside className="lg:col-span-1 print:hidden">
            <nav
              aria-label="Table of contents"
              className="sticky top-6 rounded-2xl border border-slate-800 bg-[#111624] p-4 space-y-1.5"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Contents
              </div>
              {SECTIONS.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="block rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-cyan-300 transition"
                >
                  {s.title}
                </a>
              ))}
            </nav>
          </aside>

          <main className="lg:col-span-3 space-y-6">
            {SECTIONS.map((s) => (
              <section
                key={s.id}
                id={s.id}
                className="scroll-mt-6 rounded-2xl border border-slate-800/80 bg-[#111624] p-5 space-y-2 print:border-slate-300 print:bg-white"
              >
                <h2 className="text-base font-semibold text-white print:text-black">{s.title}</h2>
                <p className="text-sm text-slate-300 leading-relaxed print:text-slate-800">{s.body}</p>
              </section>
            ))}
          </main>
        </div>
      </div>
    </div>
  );
}
