import type { Metadata } from 'next'
import { Geist, JetBrains_Mono } from 'next/font/google'
import LayoutShell from '@/components/layout-shell'
import { MotionProvider } from '@/components/shared/motion'
import { Toaster } from '@/components/ui/sonner'
import { cn } from '@/lib/utils'
import './globals.css'

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
})

export const metadata: Metadata = {
  title: 'SmartStudio AI — Music Studio Management',
  description:
    'AI-powered music studio management and audio production assistant for Muzico, Bengaluru.',
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={cn('h-full dark antialiased', geistSans.variable, jetbrainsMono.variable)}
    >
      <body className="min-h-full bg-bg-primary font-sans text-text-primary">
        <MotionProvider>
          <LayoutShell>{children}</LayoutShell>
          <Toaster />
        </MotionProvider>
      </body>
    </html>
  )
}
