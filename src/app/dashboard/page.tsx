'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import {
  Plus, Coins, ArrowRightLeft, Eye, Flame,
  Activity, Shield, TrendingUp, Wallet, ArrowRight, Loader2
} from 'lucide-react'
import Link from 'next/link'

import { AuthWrapper } from '@/components/auth-wrapper'
import { useDashboardStats } from '@/hooks/use-dashboard-stats'
import { StatCard } from '@/components/dashboard/stat-card'
import { GradientCard } from '@/components/dashboard/gradient-card'
import { ActivityChart } from '@/components/dashboard/activity-chart'
import { VirtualCard } from '@/components/dashboard/virtual-card'
import { TotalSpent } from '@/components/dashboard/total-spent'

function DashboardContent() {
  const router = useRouter()
  const [userPartyId, setUserPartyId] = useState<string | null>(null)
  const { systemStatus, isLoading, error } = useDashboardStats()

  useEffect(() => {
    const partyId = localStorage.getItem('userPartyId')
    if (!partyId) {
      router.push('/')
      return
    }
    setUserPartyId(partyId)
  }, [router])

  if (!userPartyId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
        <p className="text-muted-foreground">Loading dashboard...</p>
      </div>
    )
  }

  const actions = [
    { title: 'Create', icon: Plus, href: '/create-token', color: 'indigo' },
    { title: 'Mint', icon: Coins, href: '/mint', color: 'violet' },
    { title: 'Transfer', icon: ArrowRightLeft, href: '/transfer', color: 'emerald' },
    { title: 'Holdings', icon: Eye, href: '/holdings', color: 'amber' },
    { title: 'Burn', icon: Flame, href: '/burn', color: 'rose' },
  ]

  return (
    <div className="space-y-10 lg:space-y-12">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
        >
          <h1 className="text-4xl font-bold tracking-tight text-foreground">Overview</h1>
          <p className="text-muted-foreground mt-1">Manage your digital assets securely.</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="flex gap-2"
        >
          <Link href="/create-token">
            <button className="flex items-center gap-2 bg-foreground text-background px-5 py-2.5 rounded-full font-semibold hover:opacity-90 transition-opacity">
              <Plus size={18} />
              <span>New Token</span>
            </button>
          </Link>
        </motion.div>
      </div>

      {/* Top Stats Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        <StatCard
          title="Tokens Created"
          value={systemStatus.tokensCreated?.toString() || "0"}
          icon={Coins}
          trend="12.5%"
          trendUp={true}
          description="Total active tokens"
          color="indigo"
          delay={0.1}
        />

        <StatCard
          title="Network Status"
          value="Healthy"
          icon={Shield}
          description="All systems operational"
          color="emerald"
          delay={0.3}
        />

      </div>

      {/* Main Grid: Charts & Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-10">
        {/* Left Column (Charts) */}
        <div className="lg:col-span-2 space-y-8">
          <ActivityChart />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <TotalSpent />
            {/* Quick Actions Grid */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="glass-card p-6 rounded-[2rem] flex flex-col justify-between"
            >
              <div>
                <h3 className="text-lg font-bold mb-4">Quick Actions</h3>
                <div className="grid grid-cols-2 gap-4">
                  {actions.slice(0, 4).map((action, i) => (
                    <Link key={action.title} href={action.href}>
                      <div className="bg-secondary/50 hover:bg-secondary transition-colors p-4 rounded-2xl flex flex-col items-center gap-2 text-center group cursor-pointer">
                        <div className={`p-2 rounded-xl bg-${action.color}-100 dark:bg-${action.color}-900/20 text-${action.color}-600`}>
                          <action.icon size={20} />
                        </div>
                        <span className="text-sm font-medium">{action.title}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Right Column (Cards) */}
        <div className="space-y-8">
          <div className="h-[400px]">
            <VirtualCard />
          </div>
          <div className="h-[350px]">
            <GradientCard />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  return (
    <AuthWrapper>
      <DashboardContent />
    </AuthWrapper>
  )
}
