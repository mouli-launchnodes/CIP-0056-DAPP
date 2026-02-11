import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import { Auth0Provider } from '@auth0/nextjs-auth0/client'
import { ThemeProvider } from '@/components/theme-provider'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-heading', // Reuse for both or define separate instances if needed. CSS uses --font-heading and --font-body
})

// We'll define a second instance just to map to the variable expected by globals.css
// Actually, looking at globals.css, I set both to "Inter".
// I can just bind one font to both variables or use one variable in CSS.
// Let's keep it simple and clean.

export const metadata: Metadata = {
  title: 'Calastone Fund Network - Tokenization Platform',
  description: 'Enterprise fund tokenization platform powered by Calastone and Canton Network with CIP0056 standard compliance',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </head>
      {/* 
        We bind the single Inter instance to --font-heading. 
        Note: globals.css references var(--font-heading) and var(--font-body).
        I should probably add a style tag or class to ensure both variables are set, 
        or update globals.css to just use one. 
        
        Wait, I can pass multiple variables to the font loader in Next.js?
        No, usually one variable per loader. 
        
        Let's just load it once and use a style tag to map the other variable, 
        or simpler: load it twice or change globals.css to use one variable?
        
        Actually, simpler: I'll map the font to --font-body and update globals to use that primarily.
        But I already updated globals.css. 
        
        Let's load Inter twice with different variables to be safe and strictly follow the CSS contract.
      */}
      <body className={inter.className}>
        <style dangerouslySetInnerHTML={{
          __html: `
          :root {
            --font-heading: ${inter.style.fontFamily};
            --font-body: ${inter.style.fontFamily};
          }
        `}} />
        <ThemeProvider
          defaultTheme="light"
          storageKey="ui-theme"
        >
          <Auth0Provider>
            {children}
          </Auth0Provider>
        </ThemeProvider>
      </body>
    </html>
  )
}