import { useState } from 'react';
import { ArrowRight, CheckCircle2, Mail, MapPin, Menu, Phone, ShieldCheck, X } from 'lucide-react';
import type { PublicBootstrap } from '../types.ts';
import { formatNumber, formatUsd, formatUsdPrecise } from '../lib/format.ts';
import { apiFetch } from '../lib/api.ts';
import { Logo } from './Logo.tsx';
import { MemberLoginPanel } from './MemberLoginPanel.tsx';
import type { AuthMode } from './AuthModal.tsx';
import type { MemberUser } from '../types.ts';

interface LandingPageProps {
  data: PublicBootstrap;
  onOpenAuth: (mode: AuthMode) => void;
  onGoToPortal: () => void;
  authenticatedLabel: string | null;
  onMemberAuthenticated: (user: MemberUser, token: string) => void;
}

const HERO_IMG = '/src/assets/images/hero_avenja_architecture_1798533809507.jpg';
const ABOUT_IMG = '/src/assets/images/about_wealth_vault_1798533810378.jpg';
const REWARDS_IMG = '/src/assets/images/rewards_emblem_showcase_1798533812104.jpg';

export function LandingPage({
  data,
  onOpenAuth,
  onGoToPortal,
  authenticatedLabel,
  onMemberAuthenticated,
}: LandingPageProps) {
  const { packages, settings } = data;
  const [mobileMenu, setMobileMenu] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactStatus, setContactStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [contactBusy, setContactBusy] = useState(false);

  async function submitContact(e: React.FormEvent) {
    e.preventDefault();
    setContactBusy(true);
    setContactStatus(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          fullName: contactName,
          email: contactEmail,
          subject: contactSubject,
          message: contactMessage,
        }),
      });
      setContactStatus({ type: 'ok', text: res.message });
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      setContactStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send inquiry.',
      });
    } finally {
      setContactBusy(false);
    }
  }

  return (
    <div id="home" className="min-h-screen bg-white text-slate-900">
      {/* Zone-disciplined Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07101F]/95 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-8 px-6">
          {/* Zone 1: Wordmark */}
          <a href="#home" className="whitespace-nowrap shrink-0">
            <Logo tone="light" />
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-300 md:flex">
            <a href="#about" className="whitespace-nowrap shrink-0 transition hover:text-white">About</a>
            <a href="#how-it-works" className="whitespace-nowrap shrink-0 transition hover:text-white">How It Works</a>
            <a href="#packages" className="whitespace-nowrap shrink-0 transition hover:text-white">Packages</a>
            <a href="#plan" className="whitespace-nowrap shrink-0 transition hover:text-white">MLM Plan</a>
            <a href="#rewards" className="whitespace-nowrap shrink-0 transition hover:text-white">Rewards</a>
          </nav>

          {/* Member sign-in is always available in the hero panel. */}
          <div className="flex items-center gap-3 shrink-0">
            {authenticatedLabel && (
              <button
                type="button"
                onClick={onGoToPortal}
                className="hidden whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 md:inline-flex"
              >
                {authenticatedLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-lg p-2 text-slate-200 hover:bg-white/10 md:hidden"
            >
              {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenu && (
          <div className="border-t border-white/10 bg-[#07101F] px-6 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-medium text-slate-200">
              <a href="#about" onClick={() => setMobileMenu(false)}>About</a>
              <a href="#how-it-works" onClick={() => setMobileMenu(false)}>How It Works</a>
              <a href="#packages" onClick={() => setMobileMenu(false)}>Packages</a>
              <a href="#plan" onClick={() => setMobileMenu(false)}>MLM Plan</a>
              <a href="#rewards" onClick={() => setMobileMenu(false)}>Rewards</a>
              <a href="#contact" onClick={() => setMobileMenu(false)}>Contact</a>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenu(false);
                    onOpenAuth('login');
                  }}
                  className="flex-1 rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-white"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenu(false);
                    onOpenAuth('register');
                  }}
                  className="flex-1 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Register
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section (Dark Navy Institutional) */}
      <section className="relative overflow-hidden bg-[#07101F] text-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-10 px-6 py-16 lg:grid-cols-12 lg:py-24">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#E0BF6A] uppercase">
              Global Membership & Ledger Architecture
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-white [text-wrap:balance]">
              Transparent returns, structured commissions, verified on-chain.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300">
              {settings.tagline} Manage multiple independent IDs, monitor 2X and 3X payout caps, explore your live interactive genealogy tree, and track every dollar in a permanent accounting ledger.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500"
              >
                Create Account
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center rounded-lg border border-white/25 px-6 py-3 text-sm font-semibold text-white transition hover:border-white/50 hover:bg-white/5"
              >
                Member Login
              </button>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span>9 Membership Packages ($1 – $5,000)</span>
              <span aria-hidden="true">·</span>
              <span>BEP20 Verified Settlement</span>
              <span aria-hidden="true">·</span>
              <span>Unlimited Multi-ID Support</span>
            </div>
          </div>

          <div className="flex items-center lg:col-span-6">
            {authenticatedLabel ? (
              <div className="w-full rounded-2xl border border-white/10 bg-[#0B172A] p-8 text-center shadow-2xl">
                <p className="text-sm text-slate-300">You are signed in.</p>
                <button type="button" onClick={onGoToPortal} className="mt-4 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-500">
                  {authenticatedLabel}
                </button>
              </div>
            ) : (
              <MemberLoginPanel
                supportEmail={settings.supportEmail}
                onAuthenticated={onMemberAuthenticated}
                onRegister={() => onOpenAuth('register')}
              />
            )}
          </div>
        </div>

        {/* Full-width 4-Column Structural Program Strip */}
        <div className="border-t border-white/10 bg-[#0B172A]">
          <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-white/10 px-6 md:grid-cols-4">
            <div className="py-6 pr-4">
              <div className="font-mono text-2xl font-semibold text-[#E0BF6A] tabular-nums">
                {(settings.monthlyRoiRate * 100).toFixed(0)}%
              </div>
              <div className="mt-1 text-xs text-slate-300">Monthly ROI Credited Month-End</div>
            </div>
            <div className="py-6 px-4 md:px-6">
              <div className="font-mono text-2xl font-semibold text-white tabular-nums">
                {settings.investorCapMultiplier}X / {settings.participantCapMultiplier}X
              </div>
              <div className="mt-1 text-xs text-slate-300">Investor & Participant Payout Caps</div>
            </div>
            <div className="py-6 pr-4 md:px-6">
              <div className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">10 Levels</div>
              <div className="mt-1 text-xs text-slate-300">Direct Referral & ROI-Based Income</div>
            </div>
            <div className="py-6 pl-4 md:px-6">
              <div className="font-mono text-2xl font-semibold text-white tabular-nums">
                {settings.ranks.length} Ranks
              </div>
              <div className="mt-1 text-xs text-slate-300">Up to 2,000 One-Time Bonus Tokens</div>
            </div>
          </div>
        </div>
      </section>

      {/* About Section (Crisp White) */}
      <section id="about" className="bg-white py-20 lg:py-24">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 lg:grid-cols-12">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 lg:col-span-5">
            <img
              src={ABOUT_IMG}
              alt="Private wealth governance room"
              referrerPolicy="no-referrer"
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold tracking-[0.12em] text-emerald-700 uppercase">
              About AVENJAUNITY
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0B172A] sm:text-4xl [text-wrap:balance]">
              Built for accounting clarity at every genealogy level.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Every ID purchased inside AVENJAUNITY maintains its own isolated package cycle, monthly ROI schedule, cap tracker, upline lineage, and transaction ledger. Backend-enforced verification ensures duplicate transaction hashes are rejected, missing upline commissions are accounted separately under Flash reporting, and no payout ever exceeds the configured cap.
            </p>
            <div className="mt-8 grid grid-cols-1 gap-6 border-t border-slate-200 pt-7 sm:grid-cols-3">
              <div>
                <h3 className="text-sm font-bold text-[#0B172A]">Multi-ID Architecture</h3>
                <p className="mt-1.5 text-sm text-slate-600">Own separate positions (e.g., AVJ100001-01, -02) inside a single unified dashboard.</p>
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0B172A]">Verified BEP20 Intake</h3>
                <p className="mt-1.5 text-sm text-slate-600">Submit transaction hashes and screenshots directly against admin-configured BEP20 wallets.</p>
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0B172A]">Dynamic Rule Engine</h3>
                <p className="mt-1.5 text-sm text-slate-600">ROI rates, commission tables, caps, unlock tiers, and ranks remain centrally governed.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-slate-200 bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.12em] text-emerald-700 uppercase">
              Operating Flow
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0B172A]">
              Four verified steps from registration to compounding rank rewards.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                num: '01',
                title: 'Register Your Member ID',
                desc: 'Join via referral link or empty genealogy position. Receive your Member ID, referral link, and initial position instantly.',
              },
              {
                num: '02',
                title: 'Activate via BEP20 Transfer',
                desc: 'Select from 9 packages ($1 to $5,000), transfer USDT (BEP20), submit your transaction hash and screenshot for admin verification.',
              },
              {
                num: '03',
                title: 'Monthly ROI & Level Commissions',
                desc: 'Earn 8% monthly ROI on the last calendar date of every month, plus 10-level direct referral and ROI-based commissions.',
              },
              {
                num: '04',
                title: 'Unlock Levels & Rank Tokens',
                desc: 'Grow qualifying new business to unlock Levels 2–10 and earn one-time token rewards from Silver through Royal Diamond.',
              },
            ].map((step) => (
              <div key={step.num} className="border-t-2 border-[#0B172A] pt-5">
                <div className="font-mono text-sm font-semibold text-[#A67F28] tabular-nums">
                  {step.num}
                </div>
                <h3 className="mt-2 font-display text-lg font-bold text-[#0B172A]">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Nine Exact Membership Packages */}
      <section id="packages" className="bg-white py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold tracking-[0.12em] text-emerald-700 uppercase">
                Membership Packages
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0B172A]">
                Nine exact tiers from $1 to $5,000.
              </h2>
            </div>
            <p className="max-w-md text-sm text-slate-600">
              Every active ID receives {(settings.monthlyRoiRate * 100).toFixed(0)}% monthly ROI until its {settings.investorCapMultiplier}X investor or {settings.participantCapMultiplier}X business participant payout limit is reached.
            </p>
          </div>

          <div className="mt-10 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#07101F] text-xs font-semibold text-slate-200">
                  <th className="px-5 py-3.5">No.</th>
                  <th className="px-5 py-3.5">Package Name</th>
                  <th className="px-5 py-3.5 text-right">Investment</th>
                  <th className="px-5 py-3.5 text-right">Monthly ROI (8%)</th>
                  <th className="px-5 py-3.5 text-right">Investor Cap (2X)</th>
                  <th className="px-5 py-3.5 text-right">Participant Cap (3X)</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {packages.map((pkg) => {
                  const monthlyRoi = pkg.amount * settings.monthlyRoiRate;
                  return (
                    <tr key={pkg.id} className="transition hover:bg-slate-50">
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-500 tabular-nums">{pkg.order}</td>
                      <td className="px-5 py-3.5 font-semibold text-[#0B172A]">{pkg.name}</td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-[#0B172A] tabular-nums">
                        {formatUsd(pkg.amount, 0)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatUsdPrecise(monthlyRoi)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-slate-700 tabular-nums">
                        {formatUsdPrecise(pkg.amount * settings.investorCapMultiplier)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-[#A67F28] tabular-nums">
                        {formatUsdPrecise(pkg.amount * settings.participantCapMultiplier)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenAuth('register')}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-[#0B172A] transition hover:border-emerald-700 hover:bg-emerald-700 hover:text-white"
                        >
                          Select
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Note: After an ID reaches its payout cap, members may reactivate or upgrade using the same package amount or a higher package to start a fresh active investment cycle.
          </p>
        </div>
      </section>

      {/* Complete MLM Plan (Commissions & Unlocking) */}
      <section id="plan" className="border-t border-slate-200 bg-slate-50 py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.12em] text-emerald-700 uppercase">
              Commission Architecture
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0B172A]">
              Two distinct 10-level income streams plus transparent Flash accounting.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 bg-[#0B172A] px-6 py-4 text-white">
                <h3 className="font-display text-base font-bold">Direct Referral Income (10 Levels)</h3>
                <p className="mt-0.5 text-xs text-slate-300">One-time commission on every qualifying package purchase or upgrade.</p>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-6 py-2.5 text-left">Upline Level</th>
                    <th className="px-6 py-2.5 text-right">Rate of Package</th>
                    <th className="px-6 py-2.5 text-right">On $1,000 Package</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settings.directReferralRates.map((rate, i) => (
                    <tr key={`direct-${i}`}>
                      <td className="px-6 py-2.5 font-medium text-[#0B172A]">Level {i + 1}</td>
                      <td className="px-6 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {rate.toFixed(rate < 1 ? 2 : 0)}%
                      </td>
                      <td className="px-6 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {formatUsdPrecise((1000 * rate) / 100)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-slate-200 bg-slate-50 px-6 py-3.5 text-xs leading-relaxed text-slate-600">
                <strong className="text-[#0B172A]">Special Flash Rule:</strong> If fewer than 10 eligible upline levels exist, commissions distribute strictly to available levels. Missing upper levels are logged separately as Flash in the admin commission report.
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 bg-[#0B172A] px-6 py-4 text-white">
                <h3 className="font-display text-base font-bold">ROI-Based Level Income (10 Levels)</h3>
                <p className="mt-0.5 text-xs text-slate-300">Calculated as a percentage of downline monthly ROI — unlocked levels only.</p>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-6 py-2.5 text-left">Upline Level</th>
                    <th className="px-6 py-2.5 text-right">Percentage of ROI</th>
                    <th className="px-6 py-2.5 text-right">On $100 ROI Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settings.roiLevelRates.map((rate, i) => (
                    <tr key={`roi-lvl-${i}`}>
                      <td className="px-6 py-2.5 font-medium text-[#0B172A]">Level {i + 1}</td>
                      <td className="px-6 py-2.5 text-right font-mono font-semibold text-[#A67F28] tabular-nums">
                        {rate.toFixed(rate < 1 ? 2 : 0)}%
                      </td>
                      <td className="px-6 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {formatUsdPrecise((100 * rate) / 100)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-slate-200 bg-slate-50 px-6 py-3.5 text-xs leading-relaxed text-slate-600">
                <strong className="text-[#0B172A]">Duplicate Protection:</strong> Every monthly ROI level commission stores a unique period reference per recipient and level to prevent double-crediting.
              </div>
            </div>
          </div>

          {/* Level Unlocking Qualification Table */}
          <div className="mt-10 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="font-display text-lg font-bold text-[#0B172A]">Level Unlocking Qualification Schedule</h3>
              <p className="mt-0.5 text-sm text-slate-600">Automatically unlocks levels in your dashboard as qualifying new business is verified.</p>
            </div>
            <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-4 md:divide-x md:divide-y-0">
              {settings.levelUnlockTiers.map((tier, idx) => (
                <div key={tier.label} className="p-6">
                  <div className="text-xs font-semibold text-emerald-700">
                    {idx === 0 ? 'Upon Activation' : tier.incrementalRequired > 0 ? `${idx === 1 ? '' : '+'}${formatUsd(tier.incrementalRequired, 0)} New Business` : tier.label}
                  </div>
                  <div className="mt-2 font-display text-lg font-bold text-[#0B172A]">
                    Level{tier.levels.length > 1 ? 's' : ''} {tier.levels.join(', ')}
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                    Cumulative Target: {formatUsd(tier.cumulativeRequired, 0)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Rank Achievement Bonus (Dark Navy Prestige Section) */}
      <section id="rewards" className="bg-[#07101F] py-20 text-white lg:py-24">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold tracking-[0.12em] text-[#E0BF6A] uppercase">
              Rank Achievement Bonus
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
              Five career ranks rewarding cumulative team business in tokens.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Every rank bonus is a one-time automated token credit triggered permanently when qualifying team business reaches the milestone.
            </p>

            <div className="mt-8 overflow-hidden rounded-xl border border-white/15 bg-[#0B172A]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-semibold text-slate-300">
                    <th className="px-5 py-3.5 text-left">Rank</th>
                    <th className="px-5 py-3.5 text-right">Total Team Business</th>
                    <th className="px-5 py-3.5 text-right">One-Time Token Reward</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {settings.ranks.map((r) => (
                    <tr key={r.rank} className="transition hover:bg-white/[0.03]">
                      <td className="px-5 py-3.5 font-display font-bold tracking-wide text-[#E0BF6A]">
                        {r.rank}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-white tabular-nums">
                        {formatUsd(r.teamBusinessRequired, 0)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                        {formatNumber(r.tokenReward)} Tokens
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-white/15 bg-[#0B172A]">
              <img
                src={REWARDS_IMG}
                alt="AVENJAUNITY gold and emerald rank medallion"
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="border-t border-white/10 p-6">
                <div className="text-xs font-semibold text-[#E0BF6A]">Permanent Recognition</div>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  Once achieved, each rank remains permanently logged with its achievement date inside your member profile and reward token ledger.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="bg-white py-20 lg:py-24">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-[0.12em] text-emerald-700 uppercase">
              Contact Operations
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0B172A]">
              Speak with our member desk.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Questions regarding package activation, BEP20 payment verification, multi-ID placement, or genealogy governance are answered directly through our inquiry desk.
            </p>
            <div className="mt-8 space-y-4 text-sm text-slate-700">
              <div className="flex items-center gap-3">
                <Mail className="h-4 w-4 text-emerald-700" />
                <span>{settings.supportEmail}</span>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="h-4 w-4 text-emerald-700" />
                <span>{settings.contactPhone}</span>
              </div>
              <div className="flex items-center gap-3">
                <MapPin className="h-4 w-4 text-emerald-700" />
                <span>{settings.companyAddress}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 sm:p-8 lg:col-span-7">
            <form onSubmit={submitContact} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Email Address</label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Subject</label>
                <input
                  type="text"
                  required
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  placeholder="How can we help?"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Message</label>
                <textarea
                  rows={4}
                  required
                  minLength={10}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Provide details regarding your inquiry..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
              {contactStatus && (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${
                    contactStatus.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {contactStatus.type === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  <span>{contactStatus.text}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={contactBusy}
                className="rounded-lg bg-[#0B172A] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#11223D] disabled:opacity-60"
              >
                {contactBusy ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-white/10 bg-[#050B16] text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-6 py-12 md:flex-row md:items-center">
          <div>
            <Logo tone="light" compact />
            <p className="mt-2.5 max-w-sm text-xs leading-relaxed text-slate-400">
              {settings.siteName} member accounting platform. All commissions, monthly ROI credits, and rank token bonuses are computed strictly server-side.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-300">
            <a href="#packages" className="hover:text-white">Packages</a>
            <a href="#plan" className="hover:text-white">MLM Plan</a>
            <a href="#rewards" className="hover:text-white">Rewards</a>
            <button type="button" onClick={() => onOpenAuth('login')} className="hover:text-white">
              Member Login
            </button>
            <button type="button" onClick={() => onOpenAuth('register')} className="hover:text-white">
              Register
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('admin')}
              className="inline-flex items-center gap-1.5 text-[#E0BF6A] hover:text-white"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Super Admin
            </button>
          </div>
        </div>
        <div className="border-t border-white/10 py-4 text-center text-xs text-slate-500">
          © {new Date().getUTCFullYear()} {settings.siteName}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
