'use client'

import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import {
  Activity,
  Loader2,
  RefreshCw,
  ExternalLink,
  Filter,
  Search,
  ChevronLeft,
  ChevronRight,
  Coins,
  ArrowRightLeft,
  Flame,
  CheckCircle,
  Clock,
  AlertTriangle,
  Eye,
  Copy,
  Calendar,
  ArrowUpRight,
  ArrowDownLeft,
  Wallet,
  MoreHorizontal
} from 'lucide-react'
import { AuthWrapper } from '@/components/auth-wrapper'
import { BlockExplorerModal } from '@/components/block-explorer-modal'
import Link from 'next/link'

interface Transaction {
  id: string
  type: 'MINT' | 'TRANSFER' | 'BURN'
  amount: string
  fromPartyId?: string
  toPartyId?: string
  transactionHash?: string
  status: 'PENDING' | 'CONFIRMED' | 'FAILED'
  createdAt: string
  updatedAt: string
  user: {
    id: string
    email: string
    partyId: string
  }
  token: {
    id: string
    name: string
    currency: string
    contractAddress: string
  }
}

interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

interface Filters {
  partyId: string
  tokenId: string
  type: string
  status: string
  search: string
}

function TransactionsContent() {
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
    hasNext: false,
    hasPrev: false
  })
  const [filters, setFilters] = useState<Filters>({
    partyId: '',
    tokenId: '',
    type: '',
    status: '',
    search: ''
  })
  const [tokens, setTokens] = useState<any[]>([])
  const [showFilters, setShowFilters] = useState(false)
  const [userPartyId, setUserPartyId] = useState<string>('')
  const [sortBy, setSortBy] = useState('createdAt')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null)
  const [showBlockExplorer, setShowBlockExplorer] = useState(false)

  // Get user party ID from localStorage
  useEffect(() => {
    const storedPartyId = localStorage.getItem('userPartyId')
    if (storedPartyId) {
      setUserPartyId(storedPartyId)
      setFilters(prev => ({ ...prev, partyId: storedPartyId }))
    }
  }, [])

  // Fetch available tokens for filtering
  useEffect(() => {
    const fetchTokens = async () => {
      try {
        const partyId = localStorage.getItem('userPartyId')
        const url = partyId ? `/api/tokens?partyId=${encodeURIComponent(partyId)}` : '/api/tokens'
        const response = await fetch(url)
        if (response.ok) {
          const data = await response.json()
          setTokens(data.tokens || [])
        }
      } catch (error) {
        console.error('Error fetching tokens:', error)
      }
    }

    fetchTokens()
  }, [])

  // Fetch transactions
  const fetchTransactions = useCallback(async (page = 1, showLoading = true) => {
    if (showLoading) {
      setIsLoading(true)
    } else {
      setIsRefreshing(true)
    }

    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: pagination.limit.toString(),
        sortBy,
        sortOrder
      })

      // Add filters
      if (filters.partyId) params.append('partyId', filters.partyId)
      if (filters.tokenId) params.append('tokenId', filters.tokenId)
      if (filters.type) params.append('type', filters.type)
      if (filters.status) params.append('status', filters.status)

      const response = await fetch(`/api/transactions?${params}`)
      const data = await response.json()

      if (data.success) {
        setTransactions(data.transactions)
        setPagination(data.pagination)
      } else {
        toast.error(data.error || 'Failed to fetch transactions')
      }
    } catch (error) {
      console.error('Error fetching transactions:', error)
      toast.error('Failed to fetch transactions')
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [filters, pagination.limit, sortBy, sortOrder])

  // Initial load and when filters change
  useEffect(() => {
    fetchTransactions(1)
  }, [filters, sortBy, sortOrder])

  // Auto-refresh every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isLoading) {
        fetchTransactions(pagination.page, false)
      }
    }, 30000)

    return () => clearInterval(interval)
  }, [fetchTransactions, isLoading, pagination.page])

  const handleFilterChange = (key: keyof Filters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }))
  }

  const handlePageChange = (newPage: number) => {
    fetchTransactions(newPage)
  }

  const handleRefresh = () => {
    fetchTransactions(pagination.page, false)
  }

  const clearFilters = () => {
    setFilters({
      partyId: userPartyId,
      tokenId: '',
      type: '',
      status: '',
      search: ''
    })
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    toast.success('Copied to clipboard')
  }

  const openBlockExplorer = (transaction: Transaction) => {
    setSelectedTransaction(transaction)
    setShowBlockExplorer(true)
  }

  const getTransactionIcon = (type: string) => {
    switch (type) {
      case 'MINT': return <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"><Coins className="h-4 w-4" /></div>
      case 'TRANSFER': return <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"><ArrowRightLeft className="h-4 w-4" /></div>
      case 'BURN': return <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"><Flame className="h-4 w-4" /></div>
      default: return <div className="p-2 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"><Activity className="h-4 w-4" /></div>
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'CONFIRMED': return <CheckCircle className="h-3.5 w-3.5" />
      case 'PENDING': return <Clock className="h-3.5 w-3.5" />
      case 'FAILED': return <AlertTriangle className="h-3.5 w-3.5" />
      default: return <Clock className="h-3.5 w-3.5" />
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'CONFIRMED': return 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/30 dark:border-emerald-900/30'
      case 'PENDING': return 'text-orange-700 bg-orange-50 border-orange-200 dark:text-orange-400 dark:bg-orange-950/30 dark:border-orange-900/30'
      case 'FAILED': return 'text-red-700 bg-red-50 border-red-200 dark:text-red-400 dark:bg-red-950/30 dark:border-red-900/30'
      default: return 'text-gray-700 bg-gray-50 border-gray-200 dark:text-gray-400 dark:bg-gray-800 dark:border-gray-700'
    }
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const formatAmount = (amount: string, currency: string) => {
    const num = parseFloat(amount)
    return `${num.toLocaleString()} ${currency}`
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto py-8">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight text-foreground bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-blue-600 dark:from-teal-400 dark:to-blue-400">
            Transaction History
          </h1>
          <p className="text-muted-foreground">
            Monitor and manage all token transactions on the network
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="px-4 py-2 rounded-xl border border-border bg-card/50 hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 text-sm font-medium shadow-sm backdrop-blur-sm"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <div className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold flex items-center gap-1.5 border border-primary/20">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
            </span>
            Live
          </div>
        </div>
      </div>

      {/* Controls Section */}
      <div className="glass-card p-4 rounded-2xl border border-white/20 shadow-lg">
        <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
          {/* Left side - Search and Filters */}
          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <div className="relative group w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
              <input
                type="text"
                placeholder="Search transactions..."
                value={filters.search}
                onChange={(e) => handleFilterChange('search', e.target.value)}
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-background/50 border border-input focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all"
              />
            </div>

            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`px-4 py-2 rounded-xl border transition-all flex items-center gap-2 text-sm font-medium ${showFilters
                ? 'bg-primary/10 border-primary/30 text-primary'
                : 'bg-background/50 border-input hover:bg-accent hover:text-accent-foreground'
                }`}
            >
              <Filter className="h-4 w-4 text-foreground/70" />
              Filters
              {(filters.type || filters.status || filters.tokenId) && (
                <span className="flex h-2 w-2 rounded-full bg-primary" />
              )}
            </button>

            {(filters.search || filters.type || filters.status || filters.tokenId) && (
              <button
                onClick={clearFilters}
                className="text-sm text-center sm:text-left text-muted-foreground hover:text-foreground transition-colors px-2"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* Expandable Filters */}
        {showFilters && (
          <div className="mt-4 pt-4 border-t border-border/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-in slide-in-from-top-2 duration-200">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground ml-1">Party ID</label>
              <input
                type="text"
                placeholder="Filter by Party ID"
                value={filters.partyId}
                onChange={(e) => handleFilterChange('partyId', e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-background/50 border border-input focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none text-sm transition-all"
              />
              {userPartyId && filters.partyId !== userPartyId && (
                <button
                  onClick={() => handleFilterChange('partyId', userPartyId)}
                  className="text-xs text-primary hover:text-primary/80 transition-colors ml-1"
                >
                  Use my ID
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground ml-1">Token</label>
              <select
                value={filters.tokenId}
                onChange={(e) => handleFilterChange('tokenId', e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-background/50 border border-input focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none text-sm transition-all appearance-none"
              >
                <option value="">All Tokens</option>
                {tokens.map((token) => (
                  <option key={token.id} value={token.id}>
                    {token.name} ({token.currency})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground ml-1">Type</label>
              <select
                value={filters.type}
                onChange={(e) => handleFilterChange('type', e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-background/50 border border-input focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none text-sm transition-all appearance-none"
              >
                <option value="">All Types</option>
                <option value="MINT">Mint</option>
                <option value="TRANSFER">Transfer</option>
                <option value="BURN">Burn</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground ml-1">Status</label>
              <select
                value={filters.status}
                onChange={(e) => handleFilterChange('status', e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-background/50 border border-input focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none text-sm transition-all appearance-none"
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="FAILED">Failed</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Transactions Table */}
      <div className="glass-card rounded-2xl border border-white/20 shadow-xl overflow-hidden">
        <div className="p-6 border-b border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">Recent Activity</h3>
            <p className="text-sm text-muted-foreground">
              {pagination.total > 0
                ? `Showing ${((pagination.page - 1) * pagination.limit) + 1}-${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total} transactions`
                : 'No transactions found'
              }
            </p>
          </div>

          {filters.partyId && (
            <div className="px-3 py-1.5 rounded-lg bg-secondary/50 border border-secondary text-xs flex items-center gap-2">
              <span className="text-muted-foreground">Filtered user:</span>
              <code className="font-mono">{filters.partyId.slice(0, 16)}...</code>
            </div>
          )}
        </div>

        <div className="relative overflow-x-auto">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
              <div className="relative">
                <div className="h-16 w-16 rounded-full border-4 border-primary/20 animate-spin border-t-primary"></div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Activity className="h-6 w-6 text-primary" />
                </div>
              </div>
              <h3 className="mt-6 text-lg font-semibold">Loading transactions...</h3>
              <p className="text-muted-foreground max-w-sm mt-2">Please wait while we fetch the latest data from the ledger.</p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 px-4 text-center bg-muted/5">
              <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
                <Search className="h-8 w-8 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-semibold">No transactions found</h3>
              <p className="text-muted-foreground max-w-sm mt-2 mb-6">
                {Object.values(filters).some(f => f)
                  ? 'Try adjusting your filters to see more results.'
                  : 'No transactions have been recorded yet.'
                }
              </p>
              {Object.values(filters).some(f => f) && (
                <button
                  onClick={clearFilters}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-all font-medium"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-secondary/30 text-xs uppercase font-semibold text-muted-foreground">
                <tr>
                  <th className="px-6 py-4">Type</th>
                  <th className="px-6 py-4">Token</th>
                  <th className="px-6 py-4">Amount</th>
                  <th className="px-6 py-4">From/To</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Date</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {getTransactionIcon(tx.type)}
                        <span className="font-semibold text-foreground">{tx.type}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div>
                        <div className="font-medium text-foreground">{tx.token.name}</div>
                        <div className="text-xs text-muted-foreground">{tx.token.currency}</div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`font-mono font-medium ${tx.type === 'MINT' ? 'text-emerald-600 dark:text-emerald-400' :
                        tx.type === 'BURN' ? 'text-red-600 dark:text-red-400' :
                          'text-foreground'
                        }`}>
                        {tx.type === 'MINT' ? '+' : tx.type === 'BURN' ? '-' : ''}
                        {formatAmount(tx.amount, tx.token.currency)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1 max-w-[180px]">
                        {tx.type === 'MINT' && (
                          <div className="flex items-center gap-1.5 text-xs">
                            <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" />
                            <span className="text-muted-foreground truncate">To: {tx.toPartyId}</span>
                          </div>
                        )}
                        {tx.type === 'TRANSFER' && (
                          <>
                            <div className="flex items-center gap-1.5 text-xs">
                              <ArrowDownLeft className="h-3.5 w-3.5 text-blue-500" />
                              <span className="text-muted-foreground truncate">From: {tx.fromPartyId}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs">
                              <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" />
                              <span className="text-muted-foreground truncate">To: {tx.toPartyId}</span>
                            </div>
                          </>
                        )}
                        {tx.type === 'BURN' && (
                          <div className="flex items-center gap-1.5 text-xs">
                            <Flame className="h-3.5 w-3.5 text-red-500" />
                            <span className="text-muted-foreground truncate">From: {tx.user.partyId}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(tx.status)}`}>
                        {getStatusIcon(tx.status)}
                        {tx.status}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-muted-foreground text-xs">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDate(tx.createdAt)}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => openBlockExplorer(tx)}
                          className="p-1.5 rounded-lg hover:bg-background border border-transparent hover:border-input text-muted-foreground hover:text-foreground transition-all"
                          title="View Details"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {tx.transactionHash && (
                          <>
                            <button
                              onClick={() => copyToClipboard(tx.transactionHash!)}
                              className="p-1.5 rounded-lg hover:bg-background border border-transparent hover:border-input text-muted-foreground hover:text-foreground transition-all"
                              title="Copy Hash"
                            >
                              <Copy className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => openBlockExplorer(tx)}
                              className="p-1.5 rounded-lg hover:bg-background border border-transparent hover:border-input text-muted-foreground hover:text-foreground transition-all"
                              title="View on Explorer"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="p-4 border-t border-border/50 bg-secondary/10 flex items-center justify-between">
            <div className="text-sm text-muted-foreground">
              Page <span className="font-medium text-foreground">{pagination.page}</span> of <span className="font-medium text-foreground">{pagination.totalPages}</span>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => handlePageChange(pagination.page - 1)}
                disabled={!pagination.hasPrev}
                className="px-3 py-1.5 rounded-lg border border-input bg-background hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm font-medium flex items-center gap-1"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>

              <button
                onClick={() => handlePageChange(pagination.page + 1)}
                disabled={!pagination.hasNext}
                className="px-3 py-1.5 rounded-lg border border-input bg-background hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm font-medium flex items-center gap-1"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            title: 'Mint Tokens',
            desc: 'Create new tokens',
            icon: Coins,
            href: '/mint',
            color: 'text-emerald-500',
            bg: 'bg-emerald-500/10'
          },
          {
            title: 'Transfer Tokens',
            desc: 'Send to another party',
            icon: ArrowRightLeft,
            href: '/transfer',
            color: 'text-blue-500',
            bg: 'bg-blue-500/10'
          },
          {
            title: 'Burn Tokens',
            desc: 'Permanently destroy tokens',
            icon: Flame,
            href: '/burn',
            color: 'text-red-500',
            bg: 'bg-red-500/10'
          }
        ].map((action) => (
          <Link
            key={action.title}
            href={action.href}
            className="glass-card p-6 rounded-2xl border border-white/20 hover:border-primary/50 hover:shadow-lg transition-all duration-300 group flex items-start gap-4"
          >
            <div className={`p-3 rounded-xl ${action.bg} ${action.color} group-hover:scale-110 transition-transform duration-300`}>
              <action.icon className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors">{action.title}</h3>
              <p className="text-sm text-muted-foreground">{action.desc}</p>
            </div>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
          </Link>
        ))}
      </div>

      {/* Block Explorer Modal */}
      <BlockExplorerModal
        isOpen={showBlockExplorer}
        onClose={() => setShowBlockExplorer(false)}
        transactionHash={selectedTransaction?.transactionHash || ''}
        transaction={selectedTransaction || undefined}
      />
    </div>
  )
}

export default function TransactionsPage() {
  return (
    <AuthWrapper>
      <TransactionsContent />
    </AuthWrapper>
  )
}