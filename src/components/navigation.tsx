'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Home,
  Plus,
  Coins,
  ArrowRightLeft,
  Eye,
  Flame,
  ChevronLeft,
  ChevronRight,
  Activity,
  LogOut,
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: Home },
  { name: 'Create Token', href: '/create-token', icon: Plus },
  { name: 'Mint', href: '/mint', icon: Coins },
  { name: 'Transfer', href: '/transfer', icon: ArrowRightLeft },
  { name: 'Holdings', href: '/holdings', icon: Eye },
  { name: 'Burn', href: '/burn', icon: Flame },
  { name: 'Transactions', href: '/transactions', icon: Activity },
]

interface NavigationProps {
  onMobileMenuToggle?: (isOpen: boolean) => void
  onSidebarToggle?: (isCollapsed: boolean) => void
}

export function Navigation({ onMobileMenuToggle, onSidebarToggle }: NavigationProps) {
  const pathname = usePathname()
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [isDesktop, setIsDesktop] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const checkScreenSize = () => {
      const isDesktopSize = window.innerWidth >= 1024
      setIsDesktop(isDesktopSize)
      // Auto-collapse on smaller desktop screens if needed, or keep expanded
      if (window.innerWidth < 1280 && window.innerWidth >= 1024) {
        setIsSidebarCollapsed(true)
        onSidebarToggle?.(true)
      }
    }

    checkScreenSize()
    window.addEventListener('resize', checkScreenSize)
    return () => window.removeEventListener('resize', checkScreenSize)
  }, [onSidebarToggle])

  const toggleMobileMenu = () => {
    const newState = !isMobileMenuOpen
    setIsMobileMenuOpen(newState)
    onMobileMenuToggle?.(newState)
  }

  const toggleSidebar = () => {
    const newState = !isSidebarCollapsed
    setIsSidebarCollapsed(newState)
    onSidebarToggle?.(newState)
  }

  if (!mounted) return null

  return (
    <>
      {/* Mobile Overlay */}
      <AnimatePresence>
        {!isDesktop && isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
            onClick={() => {
              setIsMobileMenuOpen(false)
              onMobileMenuToggle?.(false)
            }}
          />
        )}
      </AnimatePresence>

      {/* Floating Sidebar */}
      <motion.aside
        className={`fixed left-4 top-4 bottom-4 z-50 flex flex-col`}
        animate={{
          width: isDesktop ? (isSidebarCollapsed ? '80px' : '260px') : (isMobileMenuOpen ? '260px' : '0px'),
          x: isDesktop ? 0 : (isMobileMenuOpen ? 0 : -300)
        }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      >
        <div className="h-full glass-panel rounded-3xl flex flex-col border border-white/20 shadow-xl overflow-hidden relative">

          {/* Decorative Gradient Blob for active feel */}
          <div className="absolute top-0 inset-x-0 h-32 bg-gradient-to-b from-teal-500/10 to-transparent pointer-events-none" />

          {/* Header / Logo */}
          <div className="p-6 flex items-center justify-between shrink-0 relative z-10">
            <Link href="/dashboard" className="flex items-center gap-3 overflow-hidden">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-blue-600 flex items-center justify-center shrink-0 shadow-lg shadow-teal-500/30 text-white font-bold text-xl">
                C
              </div>
              <AnimatePresence mode="wait">
                {!isSidebarCollapsed && (
                  <motion.div
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    className="flex flex-col"
                  >
                    <span className="font-bold text-lg leading-tight tracking-tight">Calastone</span>
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Network</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </Link>
          </div>

          {/* Toggle Button (Desktop) */}
          {isDesktop && (
            <button
              onClick={toggleSidebar}
              className="absolute -right-3 top-8 w-6 h-6 bg-white border border-border rounded-full flex items-center justify-center shadow-md text-muted-foreground hover:text-primary transition-colors z-20 hover:scale-110 active:scale-95"
            >
              {isSidebarCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            </button>
          )}

          {/* Navigation Links */}
          <div className="flex-1 overflow-y-auto py-4 px-3 space-y-2 no-scrollbar">
            {navigation.map((item) => {
              const isActive = pathname === item.href
              const Icon = item.icon

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => !isDesktop && setIsMobileMenuOpen(false)}
                  className={`group relative flex items-center gap-3 px-3 py-3 rounded-2xl transition-all duration-300 ${isActive
                    ? 'bg-primary text-primary-foreground shadow-lg shadow-teal-500/25'
                    : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
                    }`}
                >
                  <Icon
                    size={22}
                    className={`shrink-0 transition-transform duration-300 ${isActive ? 'scale-110' : 'group-hover:scale-110'}`}
                    strokeWidth={isActive ? 2.5 : 2}
                  />

                  {!isSidebarCollapsed && (
                    <motion.span
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: 'auto' }}
                      exit={{ opacity: 0, width: 0 }}
                      className="font-medium whitespace-nowrap overflow-hidden"
                    >
                      {item.name}
                    </motion.span>
                  )}

                  {/* Active Indicator Dot for Collapsed Mode */}
                  {isSidebarCollapsed && isActive && (
                    <div className="absolute right-2 w-1.5 h-1.5 rounded-full bg-white shadow-sm" />
                  )}

                  {/* Tooltip for Collapsed Mode */}
                  {isSidebarCollapsed && (
                    <div className="absolute left-full ml-4 px-3 py-1.5 bg-foreground text-background text-xs font-medium rounded-lg opacity-0 -translate-x-2 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 transition-all z-50 whitespace-nowrap shadow-xl">
                      {item.name}
                    </div>
                  )}
                </Link>
              )
            })}
          </div>

          {/* User Profile / Footer */}
          <div className="p-4 border-t border-white/10 shrink-0">
            <button className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-destructive/10 hover:text-destructive text-muted-foreground transition-all group">
              <LogOut size={22} className="shrink-0 group-hover:rotate-12 transition-transform" />
              {!isSidebarCollapsed && (
                <span className="font-medium">Logout</span>
              )}
            </button>
          </div>
        </div>
      </motion.aside>
    </>
  )
}

