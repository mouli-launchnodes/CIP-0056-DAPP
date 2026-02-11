'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Search, RefreshCw, Plus, Eye, Users, Coins, TrendingUp, X, User, Copy, Loader2, ArrowRight } from '@/lib/icons'
import { AuthWrapper } from '@/components/auth-wrapper'
import Link from 'next/link'
import { Pagination } from '@/components/pagination'
import { LoadingSkeleton } from '@/components/loading-skeleton'

interface Holding {
  id: string
  partyId: string
  tokenName: string
  currency: string
  totalBalance: string
  freeCollateral: string
  lockedCollateral: string
  contractAddress: string
  recentTransactions: Transaction[]
}

interface Transaction {
  id: string
  type: string
  amount: string
  fromPartyId?: string
  toPartyId?: string
  status: string
  transactionHash?: string
  createdAt: string
}

function HoldingsContent() {
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [filteredHoldings, setFilteredHoldings] = useState<Holding[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchPartyId, setSearchPartyId] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage] = useState(10)
  const [userPartyId, setUserPartyId] = useState<string>('')

  // Get user party ID from localStorage
  useEffect(() => {
    const storedPartyId = localStorage.getItem('userPartyId')
    if (storedPartyId) {
      setUserPartyId(storedPartyId)
      setSearchPartyId(storedPartyId) // Default to user's own party ID
    }
  }, [])

  // Calculate pagination
  const totalItems = filteredHoldings.length
  const totalPages = Math.ceil(totalItems / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const paginatedHoldings = filteredHoldings.slice(startIndex, endIndex)

  const fetchHoldings = async (partyId?: string) => {
    setIsLoading(true)
    try {
      // Always filter by party ID - either provided or user's own
      const targetPartyId = partyId || userPartyId
      if (!targetPartyId) {
        toast.error('No Party ID available')
        setIsLoading(false)
        return
      }

      const url = `/api/holdings?partyId=${encodeURIComponent(targetPartyId)}`
      const response = await fetch(url)

      if (response.ok) {
        const data = await response.json()
        setHoldings(data.holdings)
        setFilteredHoldings(data.holdings)
      } else {
        const errorData = await response.json()
        if (response.status === 404) {
          // No holdings found for this party ID
          setHoldings([])
          setFilteredHoldings([])
          toast.info(`No holdings found for Party ID: ${targetPartyId}`)
        } else {
          toast.error(errorData.error || 'Failed to fetch holdings')
        }
      }
    } catch (error) {
      console.error('Error fetching holdings:', error)
      toast.error('Error fetching holdings')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    // Only fetch holdings after we have the user's party ID
    if (userPartyId) {
      fetchHoldings(userPartyId)
    }
  }, [userPartyId])

  const handleSearch = () => {
    setCurrentPage(1) // Reset to first page when searching
    const targetPartyId = searchPartyId.trim() || userPartyId
    if (targetPartyId) {
      fetchHoldings(targetPartyId)
    } else {
      toast.error('Please enter a Party ID to search')
    }
  }

  const handlePageChange = (page: number) => {
    setCurrentPage(page)
  }

  // Calculate summary statistics
  const totalHoldings = filteredHoldings.length
  const uniqueParties = new Set(filteredHoldings.map(h => h.partyId)).size
  const uniqueTokens = new Set(filteredHoldings.map(h => h.tokenName)).size

  return (
    <div className="space-y-8 max-w-7xl mx-auto py-8">
      {/* Professional Page Header */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-blue-600 dark:from-teal-400 dark:to-blue-400">
          Tokenized Funds Portfolio
        </h1>
        <p className="text-lg text-muted-foreground max-w-3xl leading-relaxed">
          View comprehensive token balances and collateral status across all parties with real-time updates and detailed analytics.
        </p>
      </div>

      {/* Enhanced Search Section */}
      <div className="glass-card p-6 sm:p-8 rounded-[2rem] border border-white/20 shadow-xl animate-in fade-in slide-in-from-bottom-4 duration-700">
        <div className="mb-6">
          <h3 className="text-xl font-semibold flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Search className="w-4 h-4" />
            </div>
            Holdings Search
          </h3>
          <p className="text-muted-foreground ml-11">Search and filter token holdings by Party ID</p>
        </div>

        <div className="space-y-4">
          {/* Search Input with Enhanced Design */}
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-muted-foreground group-focus-within:text-sky-500 transition-colors" />
            </div>
            <input
              type="text"
              placeholder="Enter Party ID to search holdings..."
              value={searchPartyId}
              onChange={(e) => setSearchPartyId(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
              className="w-full h-12 pl-12 pr-12 rounded-xl bg-secondary/50 border border-transparent focus:border-indigo-500/30 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none font-mono text-sm shadow-inner"
            />
            {searchPartyId && (
              <button
                onClick={() => setSearchPartyId('')}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={handleSearch}
              disabled={isLoading || !searchPartyId.trim()}
              className={`btn-primary-gradient px-6 py-2.5 rounded-xl font-medium shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 flex items-center justify-center gap-2 ${isLoading ? 'opacity-80' : ''}`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Searching...
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  Search Holdings
                </>
              )}
            </button>

            {userPartyId && (
              <button
                onClick={() => {
                  setSearchPartyId(userPartyId)
                  fetchHoldings(userPartyId)
                }}
                className="px-6 py-2.5 rounded-xl font-medium bg-white dark:bg-slate-800 border border-border hover:bg-secondary text-foreground transition-all shadow-sm hover:shadow active:scale-95 flex items-center justify-center gap-2"
              >
                <Eye className="h-4 w-4" />
                My Holdings
              </button>
            )}
          </div>

          {/* Current Party ID Display */}
          {userPartyId && (
            <div className="mt-4 pt-4 border-t border-border/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm">
                  <User className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium text-foreground">Your Party ID:</span>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(userPartyId)
                    toast.success('Party ID copied to clipboard!')
                  }}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-secondary/50 hover:bg-secondary text-xs font-mono text-muted-foreground hover:text-foreground transition-colors group"
                >
                  <span className="truncate max-w-[200px] sm:max-w-md">{userPartyId}</span>
                  <Copy className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Enhanced Holdings Table */}
      <div className="glass-card rounded-[2rem] border border-white/20 shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-8 duration-700 delay-100">
        <div className="p-6 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white/5">
          <div>
            <h3 className="text-lg font-semibold">Holdings Overview</h3>
            <p className="text-sm text-muted-foreground">Real-time token balances and collateral information</p>
          </div>
          {searchPartyId && (
            <div className="px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-900/20 text-xs font-medium text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/30">
              Filtering by Party ID
            </div>
          )}
        </div>

        <div className="p-0">
          {isLoading ? (
            <div className="p-8">
              <LoadingSkeleton variant="table" rows={5} />
            </div>
          ) : filteredHoldings.length === 0 ? (
            <div className="p-16 text-center flex flex-col items-center">
              <div className="w-20 h-20 bg-secondary/50 rounded-full flex items-center justify-center mb-6 animate-pulse">
                <Search className="h-10 w-10 text-muted-foreground/50" />
              </div>
              <h3 className="text-xl font-semibold mb-2">No holdings found</h3>
              <p className="text-muted-foreground mb-8 max-w-md mx-auto">
                We couldn't find any token holdings for this Party ID. Try adjusting your search or create some tokens first.
              </p>
              <Link href="/create-token">
                <button className="btn-primary-gradient px-8 py-3 rounded-xl font-medium shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 flex items-center gap-2 transition-transform active:scale-95">
                  <Plus className="h-5 w-5" />
                  Create Token Contract
                </button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-secondary/30 border-b border-border/50 text-left">
                    <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Party ID</th>
                    <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Token</th>
                    <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Total Balance</th>
                    <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Free Collateral</th>
                    <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Locked</th>
                    <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {paginatedHoldings.map((holding) => (
                    <tr key={holding.id} className="group hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
                          <span className="font-mono text-xs text-muted-foreground truncate max-w-[120px] bg-secondary/50 px-2 py-1 rounded hover:bg-secondary hover:text-foreground transition-colors cursor-help" title={holding.partyId}>
                            {holding.partyId.substring(0, 10)}...
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-3">
                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold text-sm shadow-md">
                            {holding.currency.substring(0, 2)}
                          </div>
                          <div>
                            <div className="font-semibold text-foreground">{holding.tokenName}</div>
                            <div className="text-xs text-muted-foreground">{holding.currency}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className="font-bold text-lg text-foreground tracking-tight">{holding.totalBalance}</span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className="font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/10 px-2 py-1 rounded-lg">
                          {holding.freeCollateral}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className="font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/10 px-2 py-1 rounded-lg">
                          {holding.lockedCollateral}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium border border-emerald-200 dark:border-emerald-800">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                          Active
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        {!isLoading && filteredHoldings.length > itemsPerPage && (
          <div className="p-4 border-t border-border/50 bg-secondary/10">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              itemsPerPage={itemsPerPage}
              onPageChange={handlePageChange}
            />
          </div>
        )}
      </div>

      {/* Enhanced Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-8 duration-700 delay-200">
        <div className="glass-card p-6 rounded-2xl border border-white/20 shadow-lg relative overflow-hidden group hover:scale-[1.02] transition-transform duration-300">
          <div className="absolute top-0 right-0 p-4 opacity-50 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-indigo-500/10 flex items-center justify-center text-indigo-500">
              <Eye className="h-6 w-6" />
            </div>
          </div>
          <div className="relative">
            <p className="text-sm font-medium text-muted-foreground mb-1">Total Holdings</p>
            <h3 className="text-3xl font-bold text-foreground mb-4">{totalHoldings}</h3>
            <div className="flex items-center text-xs font-medium text-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 w-fit px-2 py-1 rounded-full">
              <TrendingUp className="h-3 w-3 mr-1" />
              Active records
            </div>
          </div>
        </div>

        <div className="glass-card p-6 rounded-2xl border border-white/20 shadow-lg relative overflow-hidden group hover:scale-[1.02] transition-transform duration-300">
          <div className="absolute top-0 right-0 p-4 opacity-50 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-violet-500/10 flex items-center justify-center text-violet-500">
              <Users className="h-6 w-6" />
            </div>
          </div>
          <div className="relative">
            <p className="text-sm font-medium text-muted-foreground mb-1">Unique Parties</p>
            <h3 className="text-3xl font-bold text-foreground mb-4">{uniqueParties}</h3>
            <div className="flex items-center text-xs font-medium text-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 w-fit px-2 py-1 rounded-full">
              <TrendingUp className="h-3 w-3 mr-1" />
              Network participants
            </div>
          </div>
        </div>

        <div className="glass-card p-6 rounded-2xl border border-white/20 shadow-lg relative overflow-hidden group hover:scale-[1.02] transition-transform duration-300">
          <div className="absolute top-0 right-0 p-4 opacity-50 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-500">
              <Coins className="h-6 w-6" />
            </div>
          </div>
          <div className="relative">
            <p className="text-sm font-medium text-muted-foreground mb-1">Unique Tokens</p>
            <h3 className="text-3xl font-bold text-foreground mb-4">{uniqueTokens}</h3>
            <div className="flex items-center text-xs font-medium text-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 w-fit px-2 py-1 rounded-full">
              <TrendingUp className="h-3 w-3 mr-1" />
              Token varieties
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function HoldingsPage() {
  return (
    <AuthWrapper>
      <HoldingsContent />
    </AuthWrapper>
  )
}