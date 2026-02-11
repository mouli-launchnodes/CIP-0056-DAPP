'use client'

import { motion } from 'framer-motion'
import { Copy, CheckCircle, Shield, Fingerprint } from 'lucide-react'
import { useState, useEffect } from 'react'
import { toast } from 'sonner'

export function VirtualCard() {
  const [userPartyId, setUserPartyId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setUserPartyId(localStorage.getItem('userPartyId'))
    setUserEmail(localStorage.getItem('userEmail'))
  }, [])

  const copyPartyId = () => {
    if (userPartyId) {
      navigator.clipboard.writeText(userPartyId)
      setCopied(true)
      toast.success('Party ID copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const shortPartyId = userPartyId
    ? userPartyId.split('::')[0]
    : 'Not allocated'

  const participantId = userPartyId?.split('::')[1] || null

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay: 0.2 }}
      className="glass-card p-6 rounded-[2rem] h-full"
    >
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-lg font-bold">Canton Party ID</h3>
        <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
          <CheckCircle size={12} />
          Active
        </div>
      </div>

      <div className="relative w-full aspect-[1.586] rounded-[1.5rem] p-6 text-indigo-900 dark:text-indigo-100 bg-gradient-to-br from-indigo-100 to-violet-200 dark:from-indigo-800 dark:to-violet-900 shadow-lg overflow-hidden group">
        <div className="absolute -right-10 -top-10 w-40 h-40 bg-indigo-300/30 rounded-full blur-2xl group-hover:bg-indigo-300/40 transition-colors" />

        <div className="relative z-10 flex flex-col justify-between h-full">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-2">
              <Fingerprint size={20} className="opacity-70" />
              <span className="text-xs font-semibold opacity-70 uppercase tracking-wider">Party Identity</span>
            </div>
            <Shield size={18} className="opacity-50" />
          </div>

          <div>
            <span className="block text-sm font-bold mb-1 tracking-tight break-all leading-snug" title={userPartyId || undefined}>
              {shortPartyId}
            </span>
            {participantId && (
              <span className="block text-[10px] font-mono opacity-50 truncate mb-3" title={participantId}>
                ::{participantId}
              </span>
            )}
            <div className="flex justify-between items-end text-xs font-medium opacity-70">
              <span className="truncate max-w-[60%]">{userEmail || 'Unknown'}</span>
              <button
                onClick={copyPartyId}
                className="flex items-center gap-1 hover:opacity-100 transition-opacity"
                title="Copy full Party ID"
              >
                {copied ? <CheckCircle size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
