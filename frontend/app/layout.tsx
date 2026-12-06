import type { Metadata, Viewport } from 'next'
import { Inter, Inter_Tight, JetBrains_Mono } from 'next/font/google'
import './globals.css'

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const display = Inter_Tight({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-display', display: 'swap' })
const label = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-label', display: 'swap' })

export const metadata: Metadata = {
  title: 'Outreach',
  description: 'Find B2B leads by describing them in a sentence: contacts, a lead score with reasons, and a first email.',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#F3F1EC',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${label.variable}`}>
      <body>{children}</body>
    </html>
  )
}
