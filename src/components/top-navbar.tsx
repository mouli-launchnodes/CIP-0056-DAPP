'use client'

import { Search, Menu, X, Settings, LogOut } from 'lucide-react'
import { ThemeToggle } from './theme-toggle'
import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { NotificationDropdown } from '@/components/notification-dropdown'
import { useUser } from '@auth0/nextjs-auth0/client'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'

interface TopNavbarProps {
  userPartyId: string
  onSidebarToggle?: (collapsed: boolean) => void
  isMobileMenuOpen?: boolean
  onMobileMenuToggle?: (isOpen: boolean) => void
}

export function TopNavbar({ userPartyId, onSidebarToggle, isMobileMenuOpen, onMobileMenuToggle }: TopNavbarProps) {
  const { user } = useUser()
  const [isScrolled, setIsScrolled] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 10)
    }
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <motion.header
      className={`fixed top-0 right-0 left-0 lg:left-[280px] z-30 h-20 px-6 sm:px-8 flex items-center justify-between transition-all duration-300 ${isScrolled ? 'bg-white/70 dark:bg-slate-900/70 backdrop-blur-md shadow-sm' : 'bg-transparent'
        }`}
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.2 }}
    >
      {/* Left Area: Mobile Toggle & Page Title/Search */}
      <div className="flex items-center gap-4 flex-1">
        {/* Mobile Menu Toggle */}
        <button
          onClick={() => onMobileMenuToggle?.(!isMobileMenuOpen)}
          className="lg:hidden p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>

        {/* Search Bar (Visual) */}
        <div className="hidden md:flex items-center max-w-md w-full">
          <div className="relative w-full group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4 group-focus-within:text-primary transition-colors" />
            <input
              type="text"
              placeholder="Search or type a command..."
              className="w-full h-10 pl-10 pr-4 rounded-full bg-white/50 dark:bg-black/20 border-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-muted-foreground/70 text-sm font-medium outline-none"
            />
          </div>
        </div>
      </div>

      {/* Right Area: Actions & Profile */}
      <div className="flex items-center gap-2 sm:gap-4">
        <ThemeToggle />

        <div className="h-8 w-[1px] bg-border/50 hidden sm:block mx-1"></div>

        <NotificationDropdown userPartyId={userPartyId} />

        {user && (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button className="flex items-center gap-3 pl-2 sm:pr-4 py-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors group outline-none">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-teal-500 to-blue-500 p-[2px]">
                  <div className="w-full h-full rounded-full bg-background flex items-center justify-center overflow-hidden">
                    {user.picture ? (
                      <img src={user.picture} alt={user.name || 'User'} className="w-full h-full object-cover" />
                    ) : (
                      <span className="font-bold text-xs text-primary">{user.name?.[0] || 'U'}</span>
                    )}
                  </div>
                </div>
                <div className="hidden sm:flex flex-col items-start">
                  <span className="text-sm font-semibold leading-none">{user.name?.split(' ')[0]}</span>
                  <span className="text-[10px] text-muted-foreground font-medium">Admin</span>
                </div>
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="z-50 min-w-[200px] bg-card/95 backdrop-blur-xl border border-white/20 shadow-2xl rounded-2xl p-2 animate-in fade-in zoom-in-95 duration-200" align="end" sideOffset={8}>
                <div className="px-3 py-2 border-b border-border/50 mb-2">
                  <p className="font-semibold text-sm">{user.name}</p>
                  <p className="text-xs text-muted-foreground truncate opacity-70">{user.email}</p>
                </div>
                <DropdownMenu.Item className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer outline-none">
                  <Settings size={16} />
                  Settings
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer outline-none text-destructive mt-1"
                  onClick={() => window.location.href = '/auth/logout'}
                >
                  <LogOut size={16} />
                  Logout
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        )}
      </div>
    </motion.header>
  )
}

