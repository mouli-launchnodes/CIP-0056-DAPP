'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { tokenCreationSchema, type TokenCreationFormData } from '@/lib/validations'
import { Loader2, CheckCircle, Copy, Plus, AlertTriangle, Coins, ArrowLeft } from '@/lib/icons'
import { AuthWrapper } from '@/components/auth-wrapper'
import Link from 'next/link'

interface DeployedContract {
  contractId: string
  contractAddress: string
  owner: string
  tokenName: string
  currency: string
}

function CreateTokenContent() {
  const [isLoading, setIsLoading] = useState(false)
  const [deployedContract, setDeployedContract] = useState<DeployedContract | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
    reset
  } = useForm<TokenCreationFormData>({
    resolver: zodResolver(tokenCreationSchema),
    defaultValues: {
      quantityPrecision: 2,
      pricePrecision: 2
    }
  })

  const currency = watch('currency')

  const onSubmit = async (data: TokenCreationFormData) => {
    setIsLoading(true)

    try {
      const partyId = localStorage.getItem('userPartyId')
      const response = await fetch('/api/tokens', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...data, partyId }),
      })

      const result = await response.json()

      // Handle party re-allocation after sandbox restart
      if (response.status === 409 && result.newPartyId) {
        localStorage.setItem('userPartyId', result.newPartyId)
        toast.info('Session updated after ledger restart. Retrying...')
        // Retry with the new party ID
        const retryResponse = await fetch('/api/tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...data, partyId: result.newPartyId }),
        })
        const retryResult = await retryResponse.json()
        if (!retryResponse.ok) {
          throw new Error(retryResult.error || 'Failed to deploy token contract')
        }
        setDeployedContract(retryResult.contract)
        toast.success('Token contract deployed successfully!')
        reset()
        return
      }

      if (!response.ok) {
        throw new Error(result.error || 'Failed to deploy token contract')
      }
      setDeployedContract(result.contract)
      toast.success('Token contract deployed successfully!')
      reset()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to deploy token contract. Please try again.'
      toast.error(message)
      console.error('Token creation error:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    toast.success('Copied to clipboard!')
  }

  return (
    <div className="space-y-8">
      {/* Professional Page Header */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-blue-600 dark:from-teal-400 dark:to-blue-400">
          Tokenise Fund Contract
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl leading-relaxed">
          Deploy a new CIP0056-compliant token contract on the Calastone Fund Network with enterprise-grade security and compliance features.
        </p>
      </div>

      {/* Enhanced Form Card */}
      <div className="glass-card rounded-[2rem] p-8 sm:p-10 border border-white/20 shadow-xl relative overflow-hidden">
        {/* Decorative background blob */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative mb-8">
          <h2 className="text-2xl font-semibold mb-2 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Coins className="w-5 h-5" />
            </div>
            Token Configuration
          </h2>
          <p className="text-muted-foreground ml-13">
            Configure your token parameters and deploy the smart contract.
          </p>
        </div>

        <div className="relative">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
            {/* Basic Information Section */}
            <div className="space-y-6">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider pl-1 border-l-2 border-indigo-500 pl-3">Basic Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2 group">
                  <label htmlFor="tokenName" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-indigo-600 transition-colors">Token Name</label>
                  <div className="relative">
                    <input
                      id="tokenName"
                      placeholder="e.g., Green Energy Fund"
                      {...register('tokenName')}
                      disabled={isLoading}
                      className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none px-4 text-sm placeholder:text-muted-foreground/50 hover:bg-secondary/80"
                    />
                  </div>
                  {errors.tokenName && (
                    <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                      <AlertTriangle className="h-3 w-3" />
                      {errors.tokenName.message}
                    </div>
                  )}
                </div>

                <div className="space-y-2 group">
                  <label htmlFor="currency" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-indigo-600 transition-colors">Currency</label>
                  <div className="relative">
                    <select
                      id="currency"
                      {...register('currency')}
                      disabled={isLoading}
                      className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none px-4 text-sm cursor-pointer hover:bg-secondary/80 appearance-none"
                    >
                      <option value="">Select currency</option>
                      <option value="USD">USD - US Dollar</option>
                      <option value="EUR">EUR - Euro</option>
                      <option value="GBP">GBP - British Pound</option>
                    </select>
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
                      <svg width="10" height="6" viewBox="0 0 10 6" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </div>
                  </div>
                  {errors.currency && (
                    <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                      <AlertTriangle className="h-3 w-3" />
                      {errors.currency.message}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Precision Settings Section */}
            <div className="space-y-6">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider pl-1 border-l-2 border-indigo-500 pl-3">Precision Settings</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2 group">
                  <label htmlFor="quantityPrecision" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-indigo-600 transition-colors">Quantity Precision</label>
                  <input
                    id="quantityPrecision"
                    type="number"
                    min="0"
                    max="18"
                    {...register('quantityPrecision', { valueAsNumber: true })}
                    disabled={isLoading}
                    className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none px-4 text-sm hover:bg-secondary/80"
                  />
                  {errors.quantityPrecision && (
                    <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                      <AlertTriangle className="h-3 w-3" />
                      {errors.quantityPrecision.message}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground pl-1">Decimals for quantities (0-18)</p>
                </div>

                <div className="space-y-2 group">
                  <label htmlFor="pricePrecision" className="text-sm font-medium text-foreground ml-1 group-focus-within:text-indigo-600 transition-colors">Price Precision</label>
                  <input
                    id="pricePrecision"
                    type="number"
                    min="0"
                    max="18"
                    {...register('pricePrecision', { valueAsNumber: true })}
                    disabled={isLoading}
                    className="w-full h-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none px-4 text-sm hover:bg-secondary/80"
                  />
                  {errors.pricePrecision && (
                    <div className="flex items-center gap-2 text-destructive text-xs pl-1">
                      <AlertTriangle className="h-3 w-3" />
                      {errors.pricePrecision.message}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground pl-1">Decimals for pricing (0-18)</p>
                </div>
              </div>
            </div>

            {/* Contract Info Preview */}
            <div className="rounded-2xl bg-secondary/30 border border-secondary p-5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-4">Contract Preview</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="flex justify-between items-center py-1">
                  <span className="text-muted-foreground">Standard</span>
                  <span className="font-semibold bg-white dark:bg-black/20 px-2 py-0.5 rounded text-xs border border-black/5 dark:border-white/5">CIP0056</span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <span className="text-muted-foreground">Network</span>
                  <span className="font-semibold flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Calastone</span>
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              className={`btn-primary-gradient w-full h-14 text-lg font-semibold shadow-xl shadow-indigo-500/20 hover:shadow-indigo-500/30 ${isLoading ? 'opacity-80 cursor-not-allowed' : ''}`}
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Deploying Contract...
                </>
              ) : (
                <>
                  <Plus className="h-5 w-5" />
                  Deploy Token Contract
                </>
              )}
            </button>
          </form>
        </div>
      </div>
      {/* Success Result Card */}
      {deployedContract && (
        <div className="glass-card rounded-[2rem] border border-emerald-500/30 shadow-2xl shadow-emerald-500/10 mt-8 relative overflow-hidden animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/5 to-teal-500/5 pointer-events-none" />

          <div className="p-8 sm:p-10 relative">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-sm">
                <CheckCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-2xl font-bold text-foreground">Contract Deployed!</h3>
                <p className="text-muted-foreground">Your token is live on Calastone Network</p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white/50 dark:bg-black/20 rounded-xl border border-black/5 dark:border-white/5 p-6 space-y-4 backdrop-blur-sm">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contract ID</label>
                  <div className="flex items-center gap-3">
                    <code className="text-sm font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/10 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-900/20 flex-1 break-all transition-colors hover:bg-emerald-100/50">
                      {deployedContract.contractId}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(deployedContract.contractId)}
                      className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
                      title="Copy Contract ID"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contract Address</label>
                  <div className="flex items-center gap-3">
                    <code className="text-sm font-mono text-muted-foreground bg-secondary/50 px-3 py-1.5 rounded-lg border border-border flex-1 break-all">
                      {deployedContract.contractAddress}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(deployedContract.contractAddress)}
                      className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
                      title="Copy Address"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-secondary/30 border border-secondary/50">
                  <label className="text-xs text-muted-foreground font-medium">Token Name</label>
                  <p className="text-lg font-semibold text-foreground mt-0.5">{deployedContract.tokenName}</p>
                </div>
                <div className="p-4 rounded-xl bg-secondary/30 border border-secondary/50">
                  <label className="text-xs text-muted-foreground font-medium">Currency</label>
                  <p className="text-lg font-semibold text-foreground mt-0.5">{deployedContract.currency}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <Link href="/mint" className="flex-1">
                <button className="w-full h-12 rounded-xl font-medium bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/30 transition-all active:scale-95 flex items-center justify-center gap-2">
                  <Coins className="h-4 w-4" />
                  Mint Tokens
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
    </div>
  )
}

export default function CreateTokenPage() {
  return (
    <AuthWrapper>
      <CreateTokenContent />
    </AuthWrapper>
  )
}