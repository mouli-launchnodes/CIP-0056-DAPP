'use client'

import { ReactNode, useState } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { TopNavbar } from '@/components/top-navbar'
import { Navigation } from '@/components/navigation'

interface AppLayoutProps {
  children: ReactNode
  userPartyId: string
}

export function AppLayout({ children, userPartyId }: AppLayoutProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  const handleSidebarToggle = (collapsed: boolean) => {
    setIsSidebarCollapsed(collapsed)
  }

  const handleMobileMenuToggle = (isOpen: boolean) => {
    setIsMobileMenuOpen(isOpen)
  }

  return (
    <div className="min-h-screen bg-background font-sans">
      {/* Navigation Sidebar */}
      <Navigation
        onMobileMenuToggle={handleMobileMenuToggle}
        onSidebarToggle={handleSidebarToggle}
      />

      {/* Main Content Wrapper */}
      <div
        className={`transition-all duration-300 min-h-screen flex flex-col ${isSidebarCollapsed ? 'lg:pl-[120px]' : 'lg:pl-[300px]'
          }`}
      >
        {/* Top Navbar */}
        <TopNavbar
          userPartyId={userPartyId}
          onSidebarToggle={handleSidebarToggle}
          isMobileMenuOpen={isMobileMenuOpen}
          onMobileMenuToggle={handleMobileMenuToggle}
        />

        {/* Main Content Content */}
        <main
          id="main-content"
          className="flex-1 pt-24 px-6 sm:px-8 lg:px-12 pb-10"
          role="main"
          aria-label="Main content"
        >
          {children}
        </main>
      </div>

      <Toaster />
    </div>
  )
}