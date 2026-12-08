'use client'

import * as React from 'react'
import Link from 'next/link'
import { motion } from 'motion/react'
import { Faders } from '@phosphor-icons/react'
import { STUDIO_EASE } from '@/components/shared/motion'
import { StudioLogo } from '@/components/shared/studio-logo'
import { cn } from '@/lib/utils'

const WAVEFORM_BARS = [
  { height: 28, peak: 52, delay: 0.0 },
  { height: 46, peak: 82, delay: 0.12 },
  { height: 34, peak: 64, delay: 0.24 },
  { height: 68, peak: 96, delay: 0.08 },
  { height: 52, peak: 86, delay: 0.32 },
  { height: 84, peak: 42, delay: 0.16 },
  { height: 62, peak: 92, delay: 0.4 },
  { height: 40, peak: 74, delay: 0.2 },
  { height: 74, peak: 46, delay: 0.36 },
  { height: 48, peak: 84, delay: 0.1 },
  { height: 64, peak: 34, delay: 0.28 },
  { height: 36, peak: 68, delay: 0.18 },
  { height: 56, peak: 88, delay: 0.06 },
  { height: 32, peak: 58, delay: 0.34 },
  { height: 44, peak: 72, delay: 0.14 },
  { height: 26, peak: 48, delay: 0.26 },
]

function StudioBrandBadge({ subtitle = 'Muzico Studios' }: { subtitle?: string }) {
  return (
    <Link
      href="/login"
      className="inline-flex items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <StudioLogo size="md" />
      <div className="text-left">
        <p className="text-sm font-semibold tracking-tight text-text-primary">
          SmartStudio AI
        </p>
        <p className="font-mono text-[10px] uppercase tracking-widest text-text-muted">
          {subtitle}
        </p>
      </div>
    </Link>
  )
}

function StudioWaveformVisual() {
  return (
    <div className="rounded-xl border border-border-default bg-bg-secondary/90 p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-border-subtle pb-3">
        <div className="flex items-center gap-2">
          <Faders weight="duotone" className="size-4 text-accent-400" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-text-secondary">
            Studio A · Console Bus
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-accent-400" />
          <span className="font-mono text-[10px] text-accent-400">96 kHz / 24-bit</span>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="mt-5 flex h-24 items-end justify-between gap-1.5 px-1"
      >
        {WAVEFORM_BARS.map((bar, idx) => (
          <motion.span
            key={idx}
            initial={{ height: `${bar.height}%`, opacity: 0.55 }}
            animate={{
              height: [`${bar.height}%`, `${bar.peak}%`, `${bar.height}%`],
              opacity: [0.65, 1, 0.65],
            }}
            transition={{
              duration: 3.4,
              repeat: Infinity,
              ease: 'easeInOut',
              delay: bar.delay,
            }}
            className={cn(
              'w-full rounded-sm',
              idx % 5 === 3
                ? 'bg-gradient-to-t from-magenta/75 to-rose'
                : 'bg-gradient-to-t from-accent-600/45 to-accent-400'
            )}
          />
        ))}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border-subtle pt-3 font-mono text-[10px] text-text-muted">
        <div>
          <p className="uppercase tracking-wider">Bookings</p>
          <p className="mt-0.5 text-text-primary">Room Sync</p>
        </div>
        <div>
          <p className="uppercase tracking-wider">Artist CRM</p>
          <p className="mt-0.5 text-rose">AI Grounded</p>
        </div>
        <div>
          <p className="uppercase tracking-wider">Audio DSP</p>
          <p className="mt-0.5 text-accent-400">Client Ready</p>
        </div>
      </div>
    </div>
  )
}

interface AuthSplitShellProps {
  children: React.ReactNode
  eyebrow?: string
  headline: string
  subheadline: string
  highlights?: { label: string; detail: string }[]
  cardMaxWidth?: 'md' | 'lg'
}

export function AuthSplitShell({
  children,
  eyebrow = 'MUZICO STUDIOS · BENGALURU',
  headline,
  subheadline,
  highlights = [
    {
      label: 'Artist CRM & AI Insights',
      detail: 'Grounded intelligence built from real bookings, projects, invoices, and timelines.',
    },
    {
      label: 'Session & Room Scheduling',
      detail: 'Acoustic space calendars, pricing automation, and studio billing in INR.',
    },
    {
      label: 'Client Portal & DSP',
      detail: 'Dedicated artist deliverables tracking paired with client-side Web Audio metering.',
    },
  ],
  cardMaxWidth = 'md',
}: AuthSplitShellProps) {
  return (
    <div className="relative flex min-h-screen w-full bg-bg-primary text-text-primary">
      {/* Subtle architectural background grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_80%_70%_at_50%_40%,#000_60%,transparent_100%)]"
      />

      {/* Left Studio Visual Showcase (Desktop) */}
      <aside className="relative hidden lg:flex lg:w-[46%] xl:w-[48%] flex-col justify-between overflow-hidden border-r border-border-subtle bg-bg-secondary/60 p-10 xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 size-96 rounded-full bg-accent-600/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -right-24 size-96 rounded-full bg-magenta/10 blur-3xl"
        />

        <div className="relative z-10">
          <StudioBrandBadge subtitle={eyebrow} />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: STUDIO_EASE }}
          className="relative z-10 my-auto max-w-lg space-y-8 py-8"
        >
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent-600/30 bg-accent-600/10 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-widest text-accent-400">
              Studio Operations Platform
            </span>
            <h2 className="text-3xl xl:text-4xl font-semibold tracking-tight text-text-primary leading-[1.15]">
              {headline}
            </h2>
            <p className="text-sm leading-relaxed text-text-secondary">{subheadline}</p>
          </div>

          <StudioWaveformVisual />

          <ul className="space-y-3 pt-1">
            {highlights.map((item) => (
              <li key={item.label} className="flex items-start gap-3">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-400" />
                <div>
                  <p className="text-xs font-semibold text-text-primary">{item.label}</p>
                  <p className="text-xs text-text-secondary leading-relaxed">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </motion.div>

        <div className="relative z-10 flex items-center justify-between border-t border-border-subtle pt-5 font-mono text-[11px] text-text-muted">
          <span>MUZICO STUDIOS</span>
          <span>SMARTSTUDIO CONSOLE</span>
        </div>
      </aside>

      {/* Right Interactive Form Column */}
      <div className="relative z-10 flex flex-1 flex-col justify-center px-4 py-8 sm:px-8 lg:px-12">
        <div className="mb-6 flex justify-center lg:hidden">
          <StudioBrandBadge subtitle={eyebrow} />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: STUDIO_EASE }}
          className={cn(
            'mx-auto w-full rounded-xl border border-border-default bg-bg-secondary p-6 sm:p-8 shadow-2xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]',
            cardMaxWidth === 'lg' ? 'max-w-lg' : 'max-w-md'
          )}
        >
          {children}
        </motion.div>
      </div>
    </div>
  )
}

export function AuthCompactShell({
  children,
  maxWidth = 'md',
}: {
  children: React.ReactNode
  maxWidth?: 'md' | 'lg'
}) {
  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center bg-bg-primary px-4 py-10 text-text-primary">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_75%_65%_at_50%_40%,#000_55%,transparent_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 h-64 w-[520px] rounded-full bg-accent-600/8 blur-3xl"
      />

      <div className="relative z-10 mb-6">
        <StudioBrandBadge />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: STUDIO_EASE }}
        className={cn(
          'relative z-10 w-full rounded-xl border border-border-default bg-bg-secondary p-6 sm:p-8 shadow-2xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]',
          maxWidth === 'lg' ? 'max-w-lg' : 'max-w-md'
        )}
      >
        {children}
      </motion.div>
    </div>
  )
}
