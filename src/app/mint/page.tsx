'use client'

import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { mintTokensSchema, type MintTokensFormData } from '@/lib/validations'
import { Loader2, CheckCircle, ExternalLink, AlertTriangle, Coins, Eye, ArrowLeft, Shield, Plus, RefreshCw } from '@/lib/icons'
import { AuthWrapper } from '@/components/auth-wrapper'
import { BlockExplorerModal } from '@/components/block-explorer-modal'
import Link from 'next/link'

interface Token {
  id: string
  name: string
  currency: string
  contractAddress: string
}

interface MintResult {
  transactionHash: string
  status: string
  blockNumber?: number
}

interface MintStatus {
  step: 'idle' | 'validating' | 'minting' | 'confirming' | 'completed' | 'error'
  message: string
  progress: number
}

function MintTokensContent() {
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingTokens, setIsLoadingTokens] = useState(false)
  const [tokens, setTokens] = useState<Token[]>([])
  const [mintResult, setMintResult] = useState<MintResult | null>(null)
  const [mintStatus, setMintStatus] = useState<MintStatus>({
    step: 'idle',
    message: '',
    progress: 0
  })
  const [showBlockExplorer, setShowBlockExplorer] = useState(false)
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date())

  const {
    register,
    handleSubmit,
    formState: { errors, isValid, touchedFields },
    setValue,
    reset,
    watch
  } = useForm<MintTokensFormData>({
    resolver: zodResolver(mintTokensSchema),
    mode: 'onChange' // Enable real-time validation
  })

  const recipientPartyId = watch('recipientPartyId')
  const tokenId = watch('tokenId')
  const amount = watch('amount')

  // Fetch available tokens with refresh capability
  const fetchTokens = async (showLoading = false) => {
    if (showLoading) setIsLoadingTokens(true)

    try {
      console.log('Fetching tokens for mint page...')
      const partyId = localStorage.getItem('userPartyId')
      const url = partyId ? `/api/tokens?partyId=${encodeURIComponent(partyId)}` : '/api/tokens'
      const response = await fetch(url, {
        // Add cache-busting to ensure fresh data
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        }
      })

      if (response.ok) {
        const data = await response.json()
        if (data.success) {
          console.log(`Found ${data.tokens?.length || 0} tokens for minting`)
          setTokens(data.tokens || [])
          setLastRefresh(new Date())

          if (data.tokens?.length > 0) {
            toast.success(`Loaded ${data.tokens.length} available tokens`)
          }
        } else {
          throw new Error(data.error || 'Failed to fetch tokens')
        }
      } else {
        const errorData = await response.json()
        throw new Error(errorData.error || `HTTP ${response.status}`)
      }
    } catch (error) {
      console.error('Error fetching tokens:', error)
      const errorMessage = error instanceof Error ? error.message : 'Error loading tokens'

      // Check if it's a DAML unavailable error
      if (errorMessage.includes('DAML ledger is required')) {
        toast.error('DAML ledger is not available. Please ensure DAML is running.')
      } else {
        toast.error(errorMessage)
      }

      // Set empty tokens array on error
      setTokens([])
    } finally {
      if (showLoading) setIsLoadingTokens(false)
    }
  }

  // Initial fetch and periodic refresh
  useEffect(() => {
    fetchTokens(true)

    // Set up periodic refresh every 30 seconds to catch new tokens
    const interval = setInterval(() => {
      fetchTokens(false)
    }, 30000)

    return () => clearInterval(interval)
  }, [])

  // Listen for page visibility changes to refresh when user returns
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        console.log('Page became visible, refreshing tokens...')
        fetchTokens(false)
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  const onSubmit = async (data: MintTokensFormData) => {
    setIsLoading(true)
    setMintResult(null)

    try {
      // Step 1: Validating
      setMintStatus({
        step: 'validating',
        message: 'Validating token and recipient information...',
        progress: 20
      })

      await new Promise(resolve => setTimeout(resolve, 800))

      // Step 2: Minting
      setMintStatus({
        step: 'minting',
        message: 'Submitting mint transaction to Calastone Network...',
        progress: 50
      })

      const partyId = localStorage.getItem('userPartyId')
      const response = await fetch('/api/mint', {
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
        setMintStatus({ step: 'error', message: 'Session updated. Please try again.', progress: 0 })
        setIsLoading(false)
        return
      }

      if (!response.ok) {
        throw new Error(responseData.error || 'Failed to mint tokens')
      }

      // Step 3: Confirming
      setMintStatus({
        step: 'confirming',
        message: 'Confirming transaction on the network...',
        progress: 80
      })

      await new Promise(resolve => setTimeout(resolve, 1000))

      // Step 4: Completed
      setMintStatus({
        step: 'completed',
        message: 'Tokens minted successfully!',
        progress: 100
      })

      setMintResult(responseData.transaction)
      toast.success('Tokens minted successfully!')

      // Refresh token list to show updated total supply
      setTimeout(() => {
        fetchTokens(false)
      }, 1000)

      reset()

    } catch (error) {
      setMintStatus({
        step: 'error',
        message: error instanceof Error ? error.message : 'Failed to mint tokens',
        progress: 0
      })
      toast.error(error instanceof Error ? error.message : 'Failed to mint tokens. Please try again.')
      console.error('Mint error:', error)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="space-y-8 max-w-5xl mx-auto py-8">
      {/* Professional Page Header */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-blue-600 dark:from-teal-400 dark:to-blue-400">
          Mint Fund Tokens
        </h1>
        <p className="text-lg text-muted-foreground max-w-3xl leading-relaxed">
          Create new tokens and distribute them to Party IDs on the Calastone Fund Network with real-time validation and enterprise security.
        </p>
      </div>

      {/* Enhanced Form Card */}
      <div className="glass-card rounded-[2rem] p-8 sm:p-10 border border-white/20 shadow-xl relative overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-700">
        {/* Decorative background blob */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative mb-8">
          <h2 className="text-2xl font-semibold mb-2 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Coins className="w-5 h-5" />
            </div>
            Mint Configuration
          </h2>
          <p className="text-muted-foreground ml-13">
            Select a token contract and specify the recipient and amount to mint new tokens.
          </p>
        </div>

        <div className="relative">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
            {/* Recipient Information Section */}
            <div className="space-y-6">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider pl-1 border-l-2 border-sky-500 pl-3">Recipient Information</h3>
              <div className="space-y-2 group">
                <label htmlFor="recipientPartyId" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-sky-600 transition-colors">Recipient Party ID</label>
                <div className="relative">
                  <input
                    id="recipientPartyId"
                    placeholder="Enter the recipient's Party ID"
                    {...register('recipientPartyId')}
                    disabled={isLoading}
                    className={`w-full h-12 rounded-xl bg-secondary/50 border focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-sky-500/10 transition-all outline-none px-4 text-sm placeholder:text-muted-foreground/50 hover:bg-secondary/80 ${touchedFields.recipientPartyId
                      ? errors.recipientPartyId
                        ? 'border-destructive focus:border-destructive'
                        : recipientPartyId && recipientPartyId.length > 0
                          ? 'border-emerald-500 focus:border-emerald-500'
                          : 'border-transparent focus:border-sky-500/30'
                      : 'border-transparent focus:border-sky-500/30'
                      }`}
                  />
                  {touchedFields.recipientPartyId && recipientPartyId && !errors.recipientPartyId && (
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <CheckCircle className="h-4 w-4 text-emerald-500" />
                    </div>
                  )}
                </div>
                {errors.recipientPartyId && (
                  <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                    <AlertTriangle className="h-3 w-3" />
                    {errors.recipientPartyId.message}
                  </div>
                )}
                {touchedFields.recipientPartyId && !errors.recipientPartyId && recipientPartyId && (
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1 pl-1">
                    <CheckCircle className="h-3 w-3" />
                    Valid Party ID format
                  </div>
                )}
                <p className="text-xs text-muted-foreground pl-1">The Party ID that will receive the newly minted tokens</p>
              </div>
            </div>

            {/* Token Selection Section */}
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider pl-1 border-l-2 border-sky-500 pl-3">Token Selection & Amount</h3>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground hidden sm:inline">
                    Last updated: {lastRefresh.toLocaleTimeString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchTokens(true)}
                    disabled={isLoadingTokens}
                    className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
                    title="Refresh token list"
                  >
                    {isLoadingTokens ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs font-medium">
                        <span className="sm:hidden">Refresh</span>
                        <RefreshCw className="h-4 w-4" />
                      </div>
                    )}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2 group">
                  <label htmlFor="tokenId" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-sky-600 transition-colors">Token/Instrument</label>
                  <div className="relative">
                    <select
                      id="tokenId"
                      {...register('tokenId')}
                      disabled={isLoading || isLoadingTokens}
                      className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-sky-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-sky-500/10 transition-all outline-none px-4 text-sm cursor-pointer hover:bg-secondary/80 appearance-none"
                    >
                      <option value="">
                        {isLoadingTokens
                          ? 'Loading tokens...'
                          : tokens.length === 0
                            ? 'No tokens available - create one first'
                            : 'Select a token to mint'
                        }
                      </option>
                      {tokens.map((token) => (
                        <option key={token.id} value={token.id}>
                          {token.name} ({token.currency}) - {token.contractAddress.substring(0, 8)}...
                        </option>
                      ))}
                    </select>
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
                      <svg width="10" height="6" viewBox="0 0 10 6" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </div>
                  </div>
                  {errors.tokenId && (
                    <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                      <AlertTriangle className="h-3 w-3" />
                      {errors.tokenId.message}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground pl-1">
                    Choose the token contract to mint from
                    {tokens.length > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium ml-1"> • {tokens.length} tokens available</span>
                    )}
                  </p>
                </div>

                <div className="space-y-2 group">
                  <label htmlFor="amount" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-sky-600 transition-colors">Token Amount</label>
                  <input
                    id="amount"
                    type="number"
                    step="0.01"
                    placeholder="Enter amount to mint"
                    {...register('amount')}
                    disabled={isLoading}
                    className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-sky-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-sky-500/10 transition-all outline-none px-4 text-sm hover:bg-secondary/80"
                  />
                  {errors.amount && (
                    <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                      <AlertTriangle className="h-3 w-3" />
                      {errors.amount.message}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground pl-1">Number of tokens to create and distribute</p>
                </div>
              </div>
            </div>

            {/* Warning for no tokens */}
            {!isLoadingTokens && tokens.length === 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-4 flex items-start gap-4">
                <div className="p-2 bg-amber-500/20 rounded-lg text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <h4 className="text-sm font-semibold text-amber-900 dark:text-amber-200 mb-1">No tokens available for minting</h4>
                  <p className="text-sm text-amber-800/80 dark:text-amber-300/80 mb-3">You need to create a token contract first before you can mint tokens.</p>
                  <Link href="/create-token">
                    <button type="button" className="text-xs font-semibold bg-amber-500 text-white px-3 py-1.5 rounded-lg hover:bg-amber-600 transition-colors flex items-center gap-1.5">
                      <Plus className="h-3.5 w-3.5" />
                      Create Token
                    </button>
                  </Link>
                </div>
              </div>
            )}

            {/* Loading state for tokens */}
            {isLoadingTokens && (
              <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 p-4 flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
                <div>
                  <h4 className="text-sm font-semibold text-blue-900 dark:text-blue-200">Loading available tokens...</h4>
                  <p className="text-xs text-blue-800/80 dark:text-blue-300/80">Please wait while we fetch your token contracts.</p>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              className={`btn-primary-gradient w-full h-14 text-lg font-semibold shadow-xl shadow-indigo-500/20 hover:shadow-indigo-500/30 ${(isLoading || isLoadingTokens) ? 'opacity-80 cursor-not-allowed' : ''} ${!isValid ? 'opacity-80' : ''}`}
              disabled={isLoading || isLoadingTokens || tokens.length === 0 || !isValid}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Minting Tokens...
                </>
              ) : isLoadingTokens ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Loading Tokens...
                </>
              ) : (
                <>
                  <Coins className="h-5 w-5" />
                  Mint Tokens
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
            <div className="w-12 h-12 rounded-full bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-sm">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-foreground">Minting in Progress</h3>
              <p className="text-muted-foreground">Please wait while we process your mint transaction</p>
            </div>
          </div>

          <div className="space-y-6">
            {/* Progress Bar */}
            <div className="w-full bg-secondary rounded-full h-3 overflow-hidden">
              <div
                className="bg-gradient-to-r from-indigo-500 to-violet-500 h-full rounded-full transition-all duration-500 ease-out relative"
                style={{ width: `${mintStatus.progress}%` }}
              >
                <div className="absolute inset-0 bg-white/20 animate-pulse-subtle"></div>
              </div>
            </div>

            {/* Status Message */}
            <div className="flex items-center gap-3 bg-secondary/30 p-4 rounded-xl border border-secondary">
              <div className={`w-2.5 h-2.5 rounded-full ${mintStatus.step === 'error' ? 'bg-destructive' : 'bg-emerald-500 animate-pulse'
                }`} />
              <span className="text-sm font-medium text-foreground">{mintStatus.message}</span>
            </div>

            {/* Status Steps */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Validating', step: 20 },
                { label: 'Minting', step: 50 },
                { label: 'Confirming', step: 80 },
                { label: 'Completed', step: 100 }
              ].map((s) => (
                <div key={s.label} className={`text-center py-2.5 px-1 rounded-lg text-xs font-semibold transition-colors duration-300 ${mintStatus.progress >= s.step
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
      {mintStatus.step === 'error' && !isLoading && (
        <div className="glass-card rounded-[2rem] border border-destructive/30 shadow-2xl shadow-destructive/10 p-8 mt-8 animate-in fade-in slide-in-from-bottom-4 duration-500 relative overflow-hidden">
          <div className="absolute inset-0 bg-destructive/5 pointer-events-none" />
          <div className="relative">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center text-destructive shadow-sm">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-foreground">Minting Failed</h3>
                <p className="text-muted-foreground">There was an issue processing your mint transaction</p>
              </div>
            </div>

            <div className="p-4 bg-white/50 dark:bg-black/20 border border-destructive/20 rounded-xl mb-6">
              <p className="text-destructive font-medium flex items-start gap-2">
                <span className="mt-1 block w-1.5 h-1.5 rounded-full bg-destructive flex-shrink-0" />
                {mintStatus.message}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <button
                onClick={() => {
                  setMintStatus({ step: 'idle', message: '', progress: 0 })
                }}
                className="flex-1 h-12 rounded-xl font-medium bg-foreground text-background hover:bg-foreground/90 transition-all shadow-md active:scale-95"
              >
                Try Again
              </button>
              <Link href="/create-token" className="flex-1">
                <button className="w-full h-12 rounded-xl font-medium bg-transparent border border-border hover:bg-secondary text-foreground transition-all active:scale-95">
                  Create Token First
                </button>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Success Result Card */}
      {mintResult && (
        <div className="glass-card rounded-[2rem] border border-emerald-500/30 shadow-2xl shadow-emerald-500/10 mt-8 relative overflow-hidden animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/5 to-teal-500/5 pointer-events-none" />

          <div className="p-8 sm:p-10 relative">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-sm">
                <CheckCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-2xl font-bold text-foreground">Tokens Minted Successfully!</h3>
                <p className="text-muted-foreground">Your tokens have been created and distributed to the recipient</p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white/50 dark:bg-black/20 rounded-xl border border-black/5 dark:border-white/5 p-6 space-y-4 backdrop-blur-sm">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Transaction Hash</label>
                  <div className="flex items-center gap-3">
                    <code className="text-sm font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/10 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-900/20 flex-1 break-all transition-colors hover:bg-emerald-100/50">
                      {mintResult.transactionHash}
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
                    <p className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 capitalize mt-0.5">{mintResult.status}</p>
                  </div>
                  {mintResult.blockNumber && (
                    <div className="p-4 rounded-xl bg-secondary/30 border border-secondary/50">
                      <label className="text-xs text-muted-foreground font-medium">Block Number</label>
                      <p className="text-lg font-semibold text-foreground mt-0.5">{mintResult.blockNumber}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <Link href="/holdings" className="flex-1">
                <button className="w-full h-12 rounded-xl font-medium bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/30 transition-all active:scale-95 flex items-center justify-center gap-2">
                  <Eye className="h-4 w-4" />
                  View Holdings
                </button>
              </Link>
              <Link href="/dashboard" className="flex-1">
                <button className="w-full h-12 rounded-xl font-medium bg-white dark:bg-slate-800 border border-border hover:bg-secondary text-foreground transition-all active:scale-95 flex items-center justify-center gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Dashboard
                </button>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Enhanced Information Section */}
      <div className="glass-card rounded-[2rem] p-8 border border-white/20 mt-8 animate-in fade-in slide-in-from-bottom-8 duration-700 delay-200">
        <div className="mb-6">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Shield className="w-5 h-5 text-indigo-500" />
            Minting Information
          </h3>
          <p className="text-muted-foreground text-sm ml-7">Important details about the token minting process</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h4 className="text-sm font-semibold text-foreground mb-4 uppercase tracking-wider">Process Details</h4>
            <ul className="space-y-3">
              {[
                "Tokens are minted directly to the recipient's Party ID",
                "All transactions are recorded on the Calastone Network",
                "Minting increases the total supply of the token",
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
                "Real-time validation of recipient Party IDs",
                "Atomic transaction processing",
                "Immutable transaction records",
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
        transactionHash={mintResult?.transactionHash || ''}
      />
    </div>
  )
}

export default function MintTokensPage() {
  return (
    <AuthWrapper>
      <MintTokensContent />
    </AuthWrapper>
  )
}