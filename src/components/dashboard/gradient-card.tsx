'use client'

import { motion } from 'framer-motion'
import { Shield, CheckCircle, AlertTriangle, Clock, RefreshCw } from 'lucide-react'
import { useState, useEffect } from 'react'
import { cantonAuth } from '@/lib/canton-auth'
import { toast } from 'sonner'

export function GradientCard() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [expiresAt, setExpiresAt] = useState<number | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const checkStatus = () => {
    setIsAuthenticated(cantonAuth.isAuthenticated())
    setExpiresAt(cantonAuth.getTokenInfo().expiresAt)
  }

  useEffect(() => {
    checkStatus()
    const interval = setInterval(checkStatus, 30000)
    return () => clearInterval(interval)
  }, [])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      const token = await cantonAuth.getAdminToken()
      if (token) {
        toast.success('Canton Network token refreshed')
        checkStatus()
      } else {
        toast.error('Failed to refresh token')
      }
    } catch {
      toast.error('Failed to refresh token')
    } finally {
      setIsRefreshing(false)
    }
  }

  const formatExpiry = () => {
    if (!expiresAt) return 'Unknown'
    const timeLeft = expiresAt - Date.now()
    if (timeLeft <= 0) return 'Expired'
    const minutes = Math.floor(timeLeft / (1000 * 60))
    const hours = Math.floor(minutes / 60)
    return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
  }

  const isExpiringSoon = expiresAt ? (expiresAt - Date.now()) < 15 * 60 * 1000 : false

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5 }}
      className="relative h-full min-h-[300px] rounded-[2.5rem] p-8 overflow-hidden text-white shadow-2xl shadow-indigo-500/30 flex flex-col justify-between group"
    >
      {/* Background Gradient */}
      <div className="absolute inset-0 bg-gradient-to-br from-teal-500 via-cyan-600 to-blue-700" />
      <div className="absolute inset-0 opacity-20 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] brightness-100 contrast-150 mix-blend-overlay" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 bg-white/10 backdrop-blur-3xl rounded-full mix-blend-overlay blur-xl animate-pulse-subtle" />

      {/* Content */}
      <div className="relative z-10">
        <div className="flex justify-between items-start">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/20 text-xs font-semibold">
            <Shield size={14} />
            <span>Canton Network</span>
          </div>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center hover:bg-white/30 transition-colors"
            title="Refresh token"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
        </div>

        <div className="mt-8 space-y-4">
          <div className="flex items-center gap-3">
            {!isAuthenticated ? (
              <AlertTriangle size={24} className="text-red-300" />
            ) : isExpiringSoon ? (
              <Clock size={24} className="text-yellow-300" />
            ) : (
              <CheckCircle size={24} className="text-emerald-300" />
            )}
            <span className="text-2xl font-bold">
              {!isAuthenticated ? 'Disconnected' : isExpiringSoon ? 'Expires Soon' : 'Connected'}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-cyan-100">Authentication</span>
              <span className="font-semibold">{isAuthenticated ? 'Active' : 'Inactive'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-cyan-100">Token Expiry</span>
              <span className="font-semibold">{isAuthenticated ? formatExpiry() : 'N/A'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-cyan-100">Network</span>
              <span className="font-semibold">Canton Testnet</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-cyan-100">Standard</span>
              <span className="font-semibold">CIP0056</span>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
