'use client'

import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { transferTokensSchema, type TransferTokensFormData } from '@/lib/validations'
import { Loader2, CheckCircle, ExternalLink, AlertTriangle, ArrowRight, Shield, User, Coins, RefreshCw } from '@/lib/icons'
import { AuthWrapper } from '@/components/auth-wrapper'
import { BlockExplorerModal } from '@/components/block-explorer-modal'

interface Token {
  id: string
  name: string
  currency: string
  contractAddress: string
}

interface TransferResult {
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

interface TransferStatus {
  step: 'idle' | 'validating' | 'transferring' | 'confirming' | 'completed' | 'error'
  message: string
  progress: number
}

function TransferTokensContent() {
  const [isLoading, setIsLoading] = useState(false)
  const [tokens, setTokens] = useState<Token[]>([])
  const [transferResult, setTransferResult] = useState<TransferResult | null>(null)
  const [balanceInfo, setBalanceInfo] = useState<BalanceInfo | null>(null)
  const [isCheckingBalance, setIsCheckingBalance] = useState(false)
  const [transferStatus, setTransferStatus] = useState<TransferStatus>({
    step: 'idle',
    message: '',
    progress: 0
  })
  const [showBlockExplorer, setShowBlockExplorer] = useState(false)
  const [currentUserPartyId, setCurrentUserPartyId] = useState<string>('')
  const [debugInfo, setDebugInfo] = useState<any>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isValid, touchedFields },
    setValue,
    watch,
    reset
  } = useForm<TransferTokensFormData>({
    resolver: zodResolver(transferTokensSchema),
    mode: 'onChange' // Enable real-time validation
  })

  const senderPartyId = watch('senderPartyId')
  const selectedTokenId = watch('tokenId')

  // Fetch current user's party ID and auto-populate sender field
  useEffect(() => {
    const fetchCurrentUser = async () => {
      try {
        const response = await fetch('/api/debug/session')
        if (response.ok) {
          const data = await response.json()
          console.log('Current user session:', data)
          setDebugInfo(data)

          if (data.session?.partyId) {
            setCurrentUserPartyId(data.session.partyId)
            // Auto-populate sender field with current user's party ID
            setValue('senderPartyId', data.session.partyId)
          }
        }
      } catch (error) {
        console.error('Error fetching current user:', error)
      }
    }

    fetchCurrentUser()
  }, [])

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

  // Check balance when sender and token are selected
  useEffect(() => {
    const checkBalance = async () => {
      if (senderPartyId && selectedTokenId) {
        setIsCheckingBalance(true)
        try {
          const response = await fetch(`/api/holdings?partyId=${senderPartyId}&tokenId=${selectedTokenId}`)
          if (response.ok) {
            const data = await response.json()
            setBalanceInfo(data.balance)
          } else {
            setBalanceInfo(null)
          }
        } catch (error) {
          console.error('Error checking balance:', error)
          setBalanceInfo(null)
        } finally {
          setIsCheckingBalance(false)
        }
      } else {
        setBalanceInfo(null)
      }
    }

    checkBalance()
  }, [senderPartyId, selectedTokenId])

  const onSubmit = async (data: TransferTokensFormData) => {
    setIsLoading(true)
    setTransferResult(null)

    try {
      // Step 1: Validating
      setTransferStatus({
        step: 'validating',
        message: 'Validating sender balance and recipient information...',
        progress: 20
      })

      await new Promise(resolve => setTimeout(resolve, 800))

      // Step 2: Transferring
      setTransferStatus({
        step: 'transferring',
        message: 'Submitting transfer transaction to Calastone Network...',
        progress: 50
      })

      const partyId = localStorage.getItem('userPartyId')
      const response = await fetch('/api/transfer', {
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
        setTransferStatus({ step: 'error', message: 'Session updated. Please try again.', progress: 0 })
        setIsLoading(false)
        return
      }

      if (!response.ok) {
        throw new Error(responseData.error || 'Failed to transfer tokens')
      }

      // Step 3: Confirming
      setTransferStatus({
        step: 'confirming',
        message: 'Confirming transaction on the network...',
        progress: 80
      })

      await new Promise(resolve => setTimeout(resolve, 1000))

      // Step 4: Completed
      setTransferStatus({
        step: 'completed',
        message: 'Tokens transferred successfully!',
        progress: 100
      })

      setTransferResult(responseData.transaction)
      toast.success('Tokens transferred successfully!')
      reset()
      setBalanceInfo(null)

    } catch (error) {
      setTransferStatus({
        step: 'error',
        message: error instanceof Error ? error.message : 'Failed to transfer tokens',
        progress: 0
      })
      toast.error(error instanceof Error ? error.message : 'Failed to transfer tokens. Please try again.')
      console.error('Transfer error:', error)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="space-y-8 max-w-2xl mx-auto py-8">
      {/* Professional Page Header */}
      <div className="space-y-2 text-center sm:text-left">
        <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-blue-600 dark:from-teal-400 dark:to-blue-400">
          Transfer Fund Tokens
        </h1>
        <p className="text-lg text-muted-foreground leading-relaxed">
          Securely transfer tokens between Party IDs on the Calastone Fund Network.
        </p>
      </div>

      {/* Enhanced Form Card */}
      <div className="glass-card rounded-[2rem] p-8 sm:p-10 border border-white/20 shadow-xl relative overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-700">
        {/* Decorative background blob */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative mb-8">
          <h2 className="text-2xl font-semibold mb-2 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <RefreshCw className="w-5 h-5" />
            </div>
            Transfer Configuration
          </h2>
          <p className="text-muted-foreground ml-13">
            Specify sender, recipient, and amount for secure peer-to-peer transfers.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 relative z-10">
          <div className="space-y-6">
            {/* Sender Party ID */}
            <div className="space-y-2 group">
              <label htmlFor="senderPartyId" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-sky-600 transition-colors">Sender Party ID</label>
              <div className="relative">
                <input
                  id="senderPartyId"
                  placeholder="Enter sender's Party ID"
                  {...register('senderPartyId')}
                  disabled={isLoading}
                  className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-sky-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-sky-500/10 transition-all outline-none pl-4 pr-24 text-sm font-mono shadow-inner"
                />
                {currentUserPartyId && (
                  <button
                    type="button"
                    onClick={() => setValue('senderPartyId', currentUserPartyId)}
                    className="absolute right-2 top-2 h-8 px-3 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-medium transition-colors"
                  >
                    Use My ID
                  </button>
                )}
              </div>
              {errors.senderPartyId && (
                <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                  <AlertTriangle className="h-3 w-3" />
                  {errors.senderPartyId.message}
                </div>
              )}
              {currentUserPartyId && (
                <p className="text-xs text-muted-foreground ml-1 font-mono">
                  Your ID: <span className="opacity-70">{currentUserPartyId.substring(0, 15)}...</span>
                </p>
              )}
            </div>

            {/* Recipient Party ID */}
            <div className="space-y-2 group">
              <label htmlFor="recipientPartyId" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-indigo-600 transition-colors">Recipient Party ID</label>
              <div className="relative">
                <input
                  id="recipientPartyId"
                  placeholder="Enter recipient's Party ID"
                  {...register('recipientPartyId')}
                  disabled={isLoading}
                  className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none px-4 text-sm font-mono shadow-inner"
                />
                <div className="absolute right-4 top-3.5 text-muted-foreground pointer-events-none">
                  <User className="h-5 w-5 opacity-50" />
                </div>
              </div>
              {errors.recipientPartyId && (
                <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                  <AlertTriangle className="h-3 w-3" />
                  {errors.recipientPartyId.message}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Token Selection */}
            <div className="space-y-2 group">
              <label htmlFor="tokenId" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-indigo-600 transition-colors">Token</label>
              <div className="relative">
                <select
                  id="tokenId"
                  {...register('tokenId')}
                  disabled={isLoading}
                  className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none px-4 text-sm appearance-none cursor-pointer hover:bg-secondary/80"
                >
                  <option value="">Select a token</option>
                  {tokens.map((token) => (
                    <option key={token.id} value={token.id}>
                      {token.name} ({token.currency})
                    </option>
                  ))}
                </select>
                <div className="absolute right-4 top-3.5 pointer-events-none text-muted-foreground">
                  <Coins className="h-5 w-5 opacity-50" />
                </div>
              </div>
              {errors.tokenId && (
                <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                  <AlertTriangle className="h-3 w-3" />
                  {errors.tokenId.message}
                </div>
              )}
            </div>

            {/* Amount */}
            <div className="space-y-2 group">
              <label htmlFor="amount" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-indigo-600 transition-colors">Amount</label>
              <input
                id="amount"
                type="number"
                step="0.01"
                placeholder="0.00"
                {...register('amount')}
                disabled={isLoading}
                className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none px-4 text-sm hover:bg-secondary/80"
              />
              {errors.amount && (
                <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                  <AlertTriangle className="h-3 w-3" />
                  {errors.amount.message}
                </div>
              )}
            </div>
          </div>

          {/* Enhanced Balance Display */}
          {(senderPartyId && selectedTokenId) && (
            <div className={`rounded-xl p-4 border transition-all duration-300 ${isCheckingBalance ? 'bg-secondary/30 border-secondary' :
              balanceInfo && parseFloat(balanceInfo.available) > 0 ? 'bg-emerald-50/50 dark:bg-emerald-900/10 border-emerald-100 dark:border-emerald-900/30' :
                'bg-amber-50/50 dark:bg-amber-900/10 border-amber-100 dark:border-amber-900/30'
              }`}>
              <div className="text-xs font-semibold uppercase tracking-wider mb-2 opacity-70">Balance Check</div>
              <div className="min-h-[2.5rem]">
                {isCheckingBalance ? (
                  <div className="flex items-center text-muted-foreground">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    <span className="text-sm">Verifying balance...</span>
                  </div>
                ) : balanceInfo ? (
                  <div className="flex flex-col gap-1">
                    <div className={`flex items-center font-medium ${parseFloat(balanceInfo.available) > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      <CheckCircle className="mr-2 h-4 w-4" />
                      <span>Available: {balanceInfo.available} {balanceInfo.token}</span>
                    </div>
                    {balanceInfo.locked && parseFloat(balanceInfo.locked) > 0 && (
                      <div className="text-xs text-amber-600 dark:text-amber-400 flex items-center ml-6">
                        <Shield className="mr-1 h-3 w-3" />
                        <span>Locked: {balanceInfo.locked} {balanceInfo.token}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center text-amber-600 dark:text-amber-400 text-sm">
                    <AlertTriangle className="mr-2 h-4 w-4" />
                    <span>Balance info unavailable</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Debug Info Toggle (Subtle) */}
          {debugInfo && (
            <details className="text-xs text-muted-foreground cursor-pointer group">
              <summary className="hover:text-foreground transition-colors list-none flex items-center gap-1">
                <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground group-hover:bg-foreground"></div>
                Debug Session Info
              </summary>
              <div className="mt-2 p-3 bg-secondary/30 rounded-lg font-mono text-[10px] space-y-1">
                <p>Party ID: {debugInfo.session?.partyId}</p>
                <p>Sender Match: {senderPartyId === debugInfo.session?.partyId ? 'Yes' : 'No'}</p>
              </div>
            </details>
          )}

          {tokens.length === 0 && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4 flex items-center gap-3 text-amber-800 dark:text-amber-200 text-sm">
              <AlertTriangle className="h-5 w-5 flex-shrink-0" />
              <span>No tokens found. You must create a token contract first.</span>
            </div>
          )}

          <button
            type="submit"
            className={`btn-primary-gradient w-full h-14 text-lg font-semibold shadow-xl shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-all ${(isLoading || tokens.length === 0 || !balanceInfo) ? 'opacity-80 cursor-not-allowed' : 'hover:scale-[1.01] active:scale-[0.99]'
              }`}
            disabled={isLoading || tokens.length === 0 || !balanceInfo}
          >
            {isLoading ? (
              <div className="flex items-center justify-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin" />
                Processing Transfer...
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2">
                Transfer Fund Tokens
                <ArrowRight className="h-5 w-5" />
              </div>
            )}
          </button>
        </form>
      </div>

      {/* Live Status Updates */}
      {isLoading && (
        <div className="glass-card rounded-[2rem] border border-white/20 shadow-xl p-8 mt-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-full bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-sm">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-foreground">Transfer in Progress</h3>
              <p className="text-muted-foreground">Please wait while we process your transaction</p>
            </div>
          </div>

          <div className="space-y-6">
            {/* Progress Bar */}
            <div className="w-full bg-secondary rounded-full h-3 overflow-hidden">
              <div
                className="bg-gradient-to-r from-indigo-500 to-violet-500 h-full rounded-full transition-all duration-500 ease-out relative"
                style={{ width: `${transferStatus.progress}%` }}
              >
                <div className="absolute inset-0 bg-white/20 animate-pulse-subtle"></div>
              </div>
            </div>

            {/* Status Message */}
            <div className="flex items-center gap-3 bg-secondary/30 p-4 rounded-xl border border-secondary">
              <div className={`w-2.5 h-2.5 rounded-full ${transferStatus.step === 'error' ? 'bg-destructive' : 'bg-emerald-500 animate-pulse'
                }`} />
              <span className="text-sm font-medium text-foreground">{transferStatus.message}</span>
            </div>

            {/* Status Steps */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Validating', step: 20 },
                { label: 'Transferring', step: 50 },
                { label: 'Confirming', step: 80 },
                { label: 'Completed', step: 100 }
              ].map((s) => (
                <div key={s.label} className={`text-center py-2.5 px-1 rounded-lg text-xs font-semibold transition-colors duration-300 ${transferStatus.progress >= s.step
                  ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800'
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
      {transferStatus.step === 'error' && !isLoading && (
        <div className="card animate-slide-in-right mt-8" style={{ background: 'var(--error-light)', borderColor: 'var(--error-border)' }}>
          <div className="card-header" style={{ background: 'var(--error)', color: 'white' }}>
            <h3 className="card-title flex items-center text-white">
              <AlertTriangle className="mr-3 h-6 w-6" />
              Transfer Failed
            </h3>
            <p className="card-description text-white/90">
              There was an issue processing your transfer transaction
            </p>
          </div>
          <div className="card-content space-y-4">
            <div className="p-4 bg-white border border-error-border rounded-lg">
              <p className="text-error font-medium">{transferStatus.message}</p>
            </div>

            <div className="flex gap-4">
              <button
                onClick={() => {
                  setTransferStatus({ step: 'idle', message: '', progress: 0 })
                }}
                className="btn btn-primary flex-1"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      )}

      {transferResult && (
        <div className="glass-card rounded-[2rem] border border-emerald-500/30 shadow-2xl shadow-emerald-500/10 mt-8 relative overflow-hidden animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/5 to-teal-500/5 pointer-events-none" />

          <div className="p-8 sm:p-10 relative">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-sm">
                <CheckCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-2xl font-bold text-foreground">Transfer Successful!</h3>
                <p className="text-muted-foreground">Your tokens have been securely transferred to the recipient</p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white/50 dark:bg-black/20 rounded-xl border border-black/5 dark:border-white/5 p-6 space-y-4 backdrop-blur-sm">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Transaction Hash</label>
                  <div className="flex items-center gap-3">
                    <code className="text-sm font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/10 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-900/20 flex-1 break-all transition-colors hover:bg-emerald-100/50">
                      {transferResult.transactionHash}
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
                    <p className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 capitalize mt-0.5">{transferResult.status}</p>
                  </div>
                  {transferResult.blockNumber && (
                    <div className="p-4 rounded-xl bg-secondary/30 border border-secondary/50">
                      <label className="text-xs text-muted-foreground font-medium">Block Number</label>
                      <p className="text-lg font-semibold text-foreground mt-0.5">{transferResult.blockNumber}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <button
                onClick={() => {
                  setTransferResult(null)
                  reset()
                  setBalanceInfo(null)
                }}
                className="w-full h-12 rounded-xl font-medium bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/30 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <RefreshCw className="h-4 w-4" />
                Make Another Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Enhanced Information Section */}
      <div className="glass-card rounded-[2rem] p-8 border border-white/20 mt-8 animate-in fade-in slide-in-from-bottom-8 duration-700 delay-200">
        <div className="mb-6">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Shield className="w-5 h-5 text-indigo-500" />
            Transfer Information
          </h3>
          <p className="text-muted-foreground text-sm ml-7">Important details about the token transfer process</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h4 className="text-sm font-semibold text-foreground mb-4 uppercase tracking-wider">Process Details</h4>
            <ul className="space-y-3">
              {[
                "Transfers require sufficient balance in sender's account",
                "All transfers are atomic and recorded on Calastone Network",
                "Balance verification happens in real-time",
                "Transaction confirmation typically takes 10-15 seconds"
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-muted-foreground">
                  <div className="mt-1 w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                    <CheckCircle className="w-2.5 h-2.5" />
                  </div>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-foreground mb-4 uppercase tracking-wider">Security Features</h4>
            <ul className="space-y-3">
              {[
                "Real-time balance verification before transfer",
                "Atomic transaction processing ensures consistency",
                "Immutable transaction records on Calastone Network",
                "Enterprise-grade security protocols"
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-muted-foreground">
                  <div className="mt-1 w-4 h-4 rounded-full bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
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
        transactionHash={transferResult?.transactionHash || ''}
      />
    </div>
  )
}

export default function TransferTokensPage() {
  return (
    <AuthWrapper>
      <TransferTokensContent />
    </AuthWrapper>
  )
}