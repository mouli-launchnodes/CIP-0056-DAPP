'use client'

import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { burnTokensSchema, type BurnTokensFormData } from '@/lib/validations'
import { Loader2, CheckCircle, ExternalLink, AlertTriangle, Flame, Eye, ArrowLeft, Shield, RefreshCw } from '@/lib/icons'
import { AuthWrapper } from '@/components/auth-wrapper'
import { BlockExplorerModal } from '@/components/block-explorer-modal'
import Link from 'next/link'

interface Token {
  id: string
  name: string
  currency: string
  contractAddress: string
  totalSupply: number
}

interface BurnResult {
  transactionHash: string
  status: string
  blockNumber?: number
}

interface BalanceInfo {
  available: string
  locked?: string
  total?: string
  token: string
}

interface BurnStatus {
  step: 'idle' | 'validating' | 'burning' | 'confirming' | 'completed' | 'error'
  message: string
  progress: number
}

function BurnTokensContent() {
  const [isLoading, setIsLoading] = useState(false)
  const [tokens, setTokens] = useState<Token[]>([])
  const [burnResult, setBurnResult] = useState<BurnResult | null>(null)
  const [balanceInfo, setBalanceInfo] = useState<BalanceInfo | null>(null)
  const [isCheckingBalance, setIsCheckingBalance] = useState(false)
  const [userPartyId, setUserPartyId] = useState<string>('')
  const [burnStatus, setBurnStatus] = useState<BurnStatus>({
    step: 'idle',
    message: '',
    progress: 0
  })
  const [showBlockExplorer, setShowBlockExplorer] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isValid, touchedFields },
    setValue,
    reset,
    watch
  } = useForm<BurnTokensFormData>({
    resolver: zodResolver(burnTokensSchema),
    mode: 'onChange'
  })

  const partyId = watch('partyId')
  const tokenId = watch('tokenId')
  const amount = watch('amount')

  // Get user party ID from localStorage
  useEffect(() => {
    const storedPartyId = localStorage.getItem('userPartyId')
    if (storedPartyId) {
      setUserPartyId(storedPartyId)
      setValue('partyId', storedPartyId)
    }
  }, [setValue])

  // Fetch available tokens
  useEffect(() => {
    const fetchTokens = async () => {
      try {
        const partyId = localStorage.getItem('userPartyId')
        const url = partyId ? `/api/tokens?partyId=${encodeURIComponent(partyId)}` : '/api/tokens'
        const response = await fetch(url)
        if (response.ok) {
          const data = await response.json()
          setTokens(data.tokens)
        }
      } catch (error) {
        console.error('Error fetching tokens:', error)
      }
    }

    fetchTokens()
  }, [])

  // Check balance when token or party ID changes
  useEffect(() => {
    const checkBalance = async () => {
      if (!tokenId || !partyId) {
        setBalanceInfo(null)
        return
      }

      setIsCheckingBalance(true)
      try {
        const response = await fetch(`/api/holdings?partyId=${encodeURIComponent(partyId)}&tokenId=${encodeURIComponent(tokenId)}`)
        const data = await response.json()

        if (data.success) {
          setBalanceInfo(data.balance)
        } else {
          setBalanceInfo({ available: '0', token: 'Unknown' })
        }
      } catch (error) {
        console.error('Error checking balance:', error)
        setBalanceInfo({ available: '0', token: 'Unknown' })
      } finally {
        setIsCheckingBalance(false)
      }
    }

    checkBalance()
  }, [tokenId, partyId])

  const refreshBalance = async () => {
    if (!tokenId || !partyId) return

    setIsCheckingBalance(true)
    try {
      const response = await fetch(`/api/holdings?partyId=${encodeURIComponent(partyId)}&tokenId=${encodeURIComponent(tokenId)}`)
      const data = await response.json()

      if (data.success) {
        setBalanceInfo(data.balance)
        toast.success('Balance refreshed')
      }
    } catch (error) {
      console.error('Error refreshing balance:', error)
      toast.error('Failed to refresh balance')
    } finally {
      setIsCheckingBalance(false)
    }
  }

  const onSubmit = async (data: BurnTokensFormData) => {
    // Validate balance before proceeding
    if (balanceInfo) {
      const requestedAmount = parseFloat(data.amount)
      const availableBalance = parseFloat(balanceInfo.available)

      if (requestedAmount > availableBalance) {
        toast.error(`Insufficient balance. Available: ${availableBalance}, Requested: ${requestedAmount}`)
        return
      }
    }

    setIsLoading(true)
    setBurnResult(null)

    try {
      // Step 1: Validating
      setBurnStatus({
        step: 'validating',
        message: 'Validating balance and burn parameters...',
        progress: 20
      })

      await new Promise(resolve => setTimeout(resolve, 800))

      // Step 2: Burning
      setBurnStatus({
        step: 'burning',
        message: 'Submitting burn transaction to Calastone Network...',
        progress: 50
      })

      const partyId = localStorage.getItem('userPartyId')
      const response = await fetch('/api/burn', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...data, partyId }),
      })

      const responseData = await response.json()

      // Handle party re-allocation after sandbox restart
      if (response.status === 409 && responseData.newPartyId) {
        localStorage.setItem('userPartyId', responseData.newPartyId)
        toast.info('Session updated after ledger restart. Please try again.')
        setBurnStatus({ step: 'error', message: 'Session updated. Please try again.', progress: 0 })
        setIsLoading(false)
        return
      }

      if (!response.ok) {
        throw new Error(responseData.error || 'Failed to burn tokens')
      }

      // Step 3: Confirming
      setBurnStatus({
        step: 'confirming',
        message: 'Confirming transaction on the network...',
        progress: 80
      })

      await new Promise(resolve => setTimeout(resolve, 1000))

      // Step 4: Completed
      setBurnStatus({
        step: 'completed',
        message: 'Tokens burned successfully!',
        progress: 100
      })

      setBurnResult(responseData.transaction)
      toast.success('Tokens burned successfully!')
      reset({
        partyId: userPartyId,
        tokenId: '',
        amount: '',
      })
      setBalanceInfo(null)

    } catch (error) {
      setBurnStatus({
        step: 'error',
        message: error instanceof Error ? error.message : 'Failed to burn tokens',
        progress: 0
      })
      toast.error(error instanceof Error ? error.message : 'Failed to burn tokens. Please try again.')
      console.error('Burn error:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const selectedToken = tokens.find(t => t.id === tokenId)
  const burnAmount = parseFloat(amount || '0')
  const availableBalance = parseFloat(balanceInfo?.available || '0')
  const isInsufficientBalance = burnAmount > availableBalance && burnAmount > 0

  return (
    <div className="space-y-8 max-w-2xl mx-auto py-8">
      {/* Professional Page Header */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl bg-clip-text text-transparent bg-gradient-to-r from-red-500 to-orange-600 dark:from-red-400 dark:to-orange-400">
          Burn Fund Tokens
        </h1>
        <p className="text-lg text-muted-foreground leading-relaxed">
          Permanently destroy tokens from circulation. This action is <strong className="text-destructive font-semibold">irreversible</strong> and will reduce the total supply.
        </p>
      </div>

      {/* Enhanced Form Card */}
      <div className="glass-card p-6 sm:p-8 rounded-[2rem] border border-white/20 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 p-6 opacity-5">
          <Flame className="w-32 h-32 text-orange-500 transform rotate-12" />
        </div>

        <div className="relative">
          <div className="mb-8">
            <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
              <div className="w-8 h-8 rounded-lg bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center text-orange-600 dark:text-orange-400">
                <Flame className="w-4 h-4" />
              </div>
              Burn Configuration
            </h2>
            <p className="text-sm text-muted-foreground mt-1 ml-10">
              Select a token and specify the amount to permanently remove from circulation
            </p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            {/* Party Information Section */}
            <div className="space-y-4">
              <label htmlFor="partyId" className="text-sm font-medium text-foreground flex items-center justify-between">
                <span>Party ID <span className="text-destructive">*</span></span>
                {userPartyId && (
                  <span className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 bg-emerald-50 dark:bg-emerald-900/20 px-2 py-0.5 rounded-full">
                    <CheckCircle className="h-3 w-3" />
                    Using stored Party ID
                  </span>
                )}
              </label>
              <div className="relative group">
                <input
                  id="partyId"
                  placeholder="Enter your Party ID"
                  {...register('partyId')}
                  disabled={isLoading || !!userPartyId}
                  className={`w-full h-12 px-4 rounded-xl bg-background/50 border transition-all duration-200 outline-none focus:ring-2 focus:ring-orange-500/20 disabled:opacity-50 disabled:cursor-not-allowed ${touchedFields.partyId && errors.partyId ? 'border-destructive focus:border-destructive' : 'border-input hover:border-orange-500/50 focus:border-orange-500'
                    }`}
                />
              </div>
              {errors.partyId && (
                <p className="text-xs text-destructive flex items-center gap-1 mt-1 animate-in slide-in-from-top-1">
                  <AlertTriangle className="h-3 w-3" />
                  {errors.partyId.message}
                </p>
              )}
            </div>

            {/* Token Selection & Amount Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <label htmlFor="tokenId" className="text-sm font-medium text-foreground">
                  Token to Burn <span className="text-destructive">*</span>
                </label>
                <div className="relative">
                  <select
                    id="tokenId"
                    {...register('tokenId')}
                    disabled={isLoading}
                    className="w-full h-12 px-4 rounded-xl bg-background/50 border border-input hover:border-orange-500/50 focus:border-orange-500 transition-all duration-200 outline-none focus:ring-2 focus:ring-orange-500/20 appearance-none cursor-pointer"
                  >
                    <option value="">Select a token</option>
                    {tokens.map((token) => (
                      <option key={token.id} value={token.id}>
                        {token.name} ({token.currency})
                      </option>
                    ))}
                  </select>
                  <div className="absolute right-4 top-1/2 transform -translate-y-1/2 pointer-events-none text-muted-foreground">
                    <svg width="10" height="6" viewBox="0 0 10 6" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                </div>
                {errors.tokenId && (
                  <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                    <AlertTriangle className="h-3 w-3" />
                    {errors.tokenId.message}
                  </p>
                )}
              </div>

              <div className="space-y-4">
                <label htmlFor="amount" className="text-sm font-medium text-foreground">
                  Amount to Burn <span className="text-destructive">*</span>
                </label>
                <input
                  id="amount"
                  type="number"
                  step="0.000001"
                  placeholder="0.000000"
                  {...register('amount')}
                  disabled={isLoading}
                  className={`w-full h-12 px-4 rounded-xl bg-background/50 border transition-all duration-200 outline-none focus:ring-2 focus:ring-orange-500/20 ${errors.amount || isInsufficientBalance ? 'border-destructive focus:border-destructive' : 'border-input hover:border-orange-500/50 focus:border-orange-500'
                    }`}
                />
                {errors.amount && (
                  <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                    <AlertTriangle className="h-3 w-3" />
                    {errors.amount.message}
                  </p>
                )}
                {isInsufficientBalance && (
                  <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                    <AlertTriangle className="h-3 w-3" />
                    Insufficient balance
                  </p>
                )}
              </div>
            </div>

            {/* Balance Display */}
            {tokenId && (
              <div className="p-4 rounded-xl bg-accent/50 border border-accent rounded-xl animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-foreground">Current Balance</h3>
                  <button
                    type="button"
                    onClick={refreshBalance}
                    disabled={isCheckingBalance}
                    className="p-1.5 rounded-lg hover:bg-background/50 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isCheckingBalance ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {isCheckingBalance ? (
                  <div className="flex items-center gap-2 py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                    <span className="text-sm text-muted-foreground">Checking balance...</span>
                  </div>
                ) : balanceInfo ? (
                  <div className="space-y-2">
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-foreground tracking-tight">
                        {parseFloat(balanceInfo.available).toLocaleString()}
                      </span>
                      <span className="text-sm font-medium text-muted-foreground">{balanceInfo.token}</span>
                    </div>

                    {burnAmount > 0 && !isInsufficientBalance && (
                      <div className="pt-2 mt-2 border-t border-border/50 flex justify-between text-xs">
                        <span className="text-muted-foreground">Remaining after burn:</span>
                        <span className="font-semibold text-orange-600 dark:text-orange-400">
                          {Math.max(0, availableBalance - burnAmount).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground py-2">Select a token to view balance</p>
                )}
              </div>
            )}

            {/* Warning for no tokens */}
            {tokens.length === 0 && (
              <div className="p-4 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex gap-3">
                <AlertTriangle className="h-5 w-5 text-yellow-600 dark:text-yellow-500 flex-shrink-0" />
                <div>
                  <h4 className="text-sm font-semibold text-yellow-800 dark:text-yellow-400">No tokens available</h4>
                  <p className="text-xs text-yellow-700/80 dark:text-yellow-500/80 mt-1">Please create a token contract first before burning tokens.</p>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              className={`w-full h-14 rounded-xl text-lg font-semibold text-white shadow-lg transition-all duration-300 flex items-center justify-center gap-2 relative overflow-hidden group ${isLoading || tokens.length === 0 || !isValid || isInsufficientBalance || !balanceInfo
                  ? 'opacity-50 cursor-not-allowed bg-muted'
                  : 'bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 shadow-orange-500/20 hover:shadow-orange-500/30 active:scale-[0.99] hover:-translate-y-0.5'
                }`}
              disabled={isLoading || tokens.length === 0 || !isValid || isInsufficientBalance || !balanceInfo}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Processing Burn...</span>
                </>
              ) : (
                <>
                  <Flame className="h-5 w-5 group-hover:scale-110 transition-transform duration-300" />
                  <span>Burn {amount ? `${amount} ${selectedToken?.currency || 'Tokens'}` : 'Tokens'}</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Live Status Updates */}
      {isLoading && (
        <div className="glass-card rounded-[2rem] border border-white/20 shadow-xl p-8 mt-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-full bg-orange-50 dark:bg-orange-900/30 flex items-center justify-center text-orange-600 dark:text-orange-400 shadow-sm">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-foreground">Burning in Progress</h3>
              <p className="text-muted-foreground">Please wait while we process your burn transaction</p>
            </div>
          </div>

          <div className="space-y-6">
            {/* Progress Bar */}
            <div className="w-full bg-secondary rounded-full h-3 overflow-hidden">
              <div
                className="bg-gradient-to-r from-red-500 to-orange-500 h-full rounded-full transition-all duration-500 ease-out relative"
                style={{ width: `${burnStatus.progress}%` }}
              >
                <div className="absolute inset-0 bg-white/20 animate-pulse-subtle"></div>
              </div>
            </div>

            {/* Status Message */}
            <div className="flex items-center gap-3 bg-secondary/30 p-4 rounded-xl border border-secondary">
              <div className={`w-2.5 h-2.5 rounded-full ${burnStatus.step === 'error' ? 'bg-destructive' : 'bg-orange-500 animate-pulse'
                }`} />
              <span className="text-sm font-medium text-foreground">{burnStatus.message}</span>
            </div>

            {/* Status Steps */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Validating', step: 20 },
                { label: 'Burning', step: 50 },
                { label: 'Confirming', step: 80 },
                { label: 'Completed', step: 100 }
              ].map((s) => (
                <div key={s.label} className={`text-center py-2.5 px-1 rounded-lg text-xs font-semibold transition-colors duration-300 ${burnStatus.progress >= s.step
                    ? 'bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border border-orange-100 dark:border-orange-800'
                    : 'bg-secondary/50 text-muted-foreground border border-transparent'
                  }`}>
                  {s.label}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Error Display */}
      {burnStatus.step === 'error' && !isLoading && (
        <div className="glass-card rounded-[2rem] border border-destructive/30 shadow-2xl shadow-destructive/10 p-8 mt-8 animate-in fade-in slide-in-from-bottom-4 duration-500 relative overflow-hidden">
          <div className="absolute inset-0 bg-destructive/5 pointer-events-none" />
          <div className="relative">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center text-destructive shadow-sm">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-foreground">Burning Failed</h3>
                <p className="text-muted-foreground">There was an issue processing your burn transaction</p>
              </div>
            </div>

            <div className="p-4 bg-white/50 dark:bg-black/20 border border-destructive/20 rounded-xl mb-6">
              <p className="text-destructive font-medium flex items-start gap-2">
                <span className="mt-1 block w-1.5 h-1.5 rounded-full bg-destructive flex-shrink-0" />
                {burnStatus.message}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <button
                onClick={() => {
                  setBurnStatus({ step: 'idle', message: '', progress: 0 })
                }}
                className="flex-1 h-12 rounded-xl font-medium bg-foreground text-background hover:bg-foreground/90 transition-all shadow-md active:scale-95"
              >
                Try Again
              </button>
              <Link href="/holdings" className="flex-1">
                <button className="w-full h-12 rounded-xl font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-all">
                  Check Holdings
                </button>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Success Result Card */}
      {burnResult && (
        <div className="glass-card rounded-[2rem] border border-emerald-500/30 shadow-2xl shadow-emerald-500/10 mt-8 relative overflow-hidden animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/5 to-teal-500/5 pointer-events-none" />

          <div className="p-8 sm:p-10 relative">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-sm">
                <CheckCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-2xl font-bold text-foreground">Tokens Burned Successfully!</h3>
                <p className="text-muted-foreground">Your tokens have been permanently removed from circulation</p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white/50 dark:bg-black/20 rounded-xl border border-black/5 dark:border-white/5 p-6 space-y-4 backdrop-blur-sm">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Transaction Hash</label>
                  <div className="flex items-center gap-3">
                    <code className="text-sm font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/10 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-900/20 flex-1 break-all transition-colors hover:bg-emerald-100/50">
                      {burnResult.transactionHash}
                    </code>
                    <button
                      type="button"
                      onClick={() => setShowBlockExplorer(true)}
                      className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
                      title="View in Block Explorer"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-secondary/30 border border-secondary/50">
                    <label className="text-xs text-muted-foreground font-medium">Status</label>
                    <p className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 capitalize mt-0.5">{burnResult.status}</p>
                  </div>
                  {burnResult.blockNumber && (
                    <div className="p-4 rounded-xl bg-secondary/30 border border-secondary/50">
                      <label className="text-xs text-muted-foreground font-medium">Block Number</label>
                      <p className="text-lg font-semibold text-foreground mt-0.5">{burnResult.blockNumber}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <Link href="/holdings" className="flex-1">
                <button className="w-full h-12 rounded-xl font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-all flex items-center justify-center gap-2">
                  <Eye className="h-4 w-4" />
                  View Holdings
                </button>
              </Link>
              <Link href="/dashboard" className="flex-1">
                <button className="w-full h-12 rounded-xl font-medium bg-foreground text-background hover:bg-foreground/90 transition-all flex items-center justify-center gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Dashboard
                </button>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Warning Information Section */}
      <div className="glass-card rounded-[2rem] p-8 border border-orange-500/20 mt-8 animate-in fade-in slide-in-from-bottom-8 duration-700 delay-200 bg-orange-50/30 dark:bg-orange-900/10">
        <div className="mb-6">
          <h3 className="text-lg font-semibold flex items-center gap-2 text-foreground">
            <AlertTriangle className="w-5 h-5 text-orange-500" />
            Important Warning
          </h3>
          <p className="text-muted-foreground text-sm ml-7">Critical information about token burning</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h4 className="text-sm font-semibold text-foreground mb-4 uppercase tracking-wider">Burn Process Details</h4>
            <ul className="space-y-3">
              {[
                { label: "Irreversible: Burned tokens cannot be recovered", strong: "Irreversible:" },
                { label: "Supply Impact: Total supply will be permanently reduced", strong: "Supply Impact:" },
                { label: "Network Fees: Transaction fees apply to burn operations", strong: "Network Fees:" },
                { label: "Confirmation: Process typically takes 10-15 seconds", strong: "Confirmation:" }
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-muted-foreground">
                  <div className="mt-1 w-4 h-4 rounded-full bg-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center flex-shrink-0">
                    <Flame className="w-2.5 h-2.5" />
                  </div>
                  <span>
                    <strong className="text-orange-700 dark:text-orange-300">{item.strong}</strong> {item.label.replace(item.strong, '')}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-foreground mb-4 uppercase tracking-wider">Security Features</h4>
            <ul className="space-y-3">
              {[
                "Real-time balance validation before burning",
                "Atomic transaction processing",
                "Immutable transaction records",
                "Enterprise-grade security protocols"
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-muted-foreground">
                  <div className="mt-1 w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                    <Shield className="w-2.5 h-2.5" />
                  </div>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Block Explorer Modal */}
      <BlockExplorerModal
        isOpen={showBlockExplorer}
        onClose={() => setShowBlockExplorer(false)}
        transactionHash={burnResult?.transactionHash || ''}
      />
    </div>
  )
}

export default function BurnTokensPage() {
  return (
    <AuthWrapper>
      <BurnTokensContent />
    </AuthWrapper>
  )
}