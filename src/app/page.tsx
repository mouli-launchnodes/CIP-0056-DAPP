'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Zap, Shield, Users, ArrowRight } from 'lucide-react'
import { ThemeToggle } from '@/components/theme-toggle'

function OnboardingContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [user, setUser] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [isOnboarding, setIsOnboarding] = useState(false)

  useEffect(() => {
    const checkAuthAndOnboarding = async () => {
      try {
        const response = await fetch('/auth/profile')
        if (response.ok) {
          const userData = await response.json()
          setUser(userData)
          setEmail(userData.email || '')

          // Check if this user has a valid party ID
          const userPartyId = localStorage.getItem('userPartyId')
          const storedAuth0Id = localStorage.getItem('auth0UserId')

          // Only redirect if the stored party belongs to THIS user
          if (userPartyId && storedAuth0Id === userData.sub) {
            console.log('Found valid party for current user:', userPartyId)
            router.push('/dashboard')
            return
          } else if (userPartyId && storedAuth0Id !== userData.sub) {
            // Different user logged in - clear old party data
            console.log('Different user detected, clearing old party data')
            localStorage.removeItem('userPartyId')
            localStorage.removeItem('userEmail')
            localStorage.removeItem('auth0UserId')
          }
        }
      } catch (error) {
        console.error('Auth check error:', error)
      } finally {
        setIsLoading(false)
      }
    }

    checkAuthAndOnboarding()

    const authSuccess = searchParams.get('auth')
    if (authSuccess === 'success') {
      toast.success('Successfully authenticated with Auth0!')
    }
  }, [router, searchParams])

  const handleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!user) {
      toast.error('Please log in first to continue with onboarding')
      return
    }

    setIsOnboarding(true)

    try {
      console.log('Starting onboarding for user:', user.email, 'Auth0 ID:', user.sub)

      // Clear any existing party data to ensure fresh allocation
      localStorage.removeItem('userPartyId')
      localStorage.removeItem('userEmail')

      const response = await fetch('/api/onboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: user.email || email,
          auth0UserId: user.sub,
          name: user.name
        }),
      })

      const result = await response.json()
      console.log('Onboarding response:', result)

      if (!response.ok) {
        throw new Error(result.error || `HTTP ${response.status}: Failed to onboard user`)
      }

      // Store the NEW party ID for this specific user
      console.log('Storing party ID:', result.partyId, 'for user:', user.email)
      localStorage.setItem('userPartyId', result.partyId)
      localStorage.setItem('userEmail', user.email || email)
      localStorage.setItem('auth0UserId', user.sub)

      if (result.isExisting) {
        toast.success(`Welcome back! Your Canton Party: ${result.partyId.split('::')[0]}`)
      } else {
        toast.success(`New Canton Party allocated: ${result.partyId.split('::')[0]}`)
      }

      router.push('/dashboard')
    } catch (error) {
      console.error('Onboarding error:', error)
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred'
      toast.error(`Failed to onboard: ${errorMessage}`)
    } finally {
      setIsOnboarding(false)
    }
  }

  if (isLoading) {
    return (
      <div className="loading-container">
        <div className="loading-spinner"></div>
        <p className="mt-4 text-muted-foreground">Loading...</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-background selection:bg-indigo-500/20">
      {/* Rich animated background */}
      <div className="fixed inset-0 -z-10">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-teal-500/10 blur-[120px] animate-pulse-subtle" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-blue-500/10 blur-[120px] animate-pulse-subtle" style={{ animationDelay: '1.5s' }} />
        <div className="absolute top-[20%] right-[20%] w-[30%] h-[30%] rounded-full bg-cyan-500/5 blur-[80px] animate-float" />
      </div>

      {/* Header with theme toggle */}
      <div className="absolute right-6 top-6 z-50">
        <ThemeToggle />
      </div>

      <div className="container mx-auto px-4 py-16 lg:py-24 relative z-10">
        {/* Hero Section */}
        <div className="mb-20 text-center space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="inline-flex items-center justify-center p-1 rounded-2xl bg-gradient-to-tr from-teal-500/20 to-blue-500/20 backdrop-blur-sm border border-teal-500/10 mb-4">
            <div className="px-4 py-1.5 rounded-xl bg-background/50 text-sm font-semibold text-teal-600 dark:text-teal-400">
              Enterprise Fund Tokenization
            </div>
          </div>

          <div className="relative">
            <h1 className="text-5xl md:text-7xl font-bold tracking-tight mb-6">
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-foreground to-foreground/70">Calastone</span>
              <br />
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-teal-400 via-cyan-500 to-blue-600 animate-shimmer bg-[length:200%_auto]">
                Fund Network
              </span>
            </h1>
            <p className="mx-auto max-w-2xl text-xl text-muted-foreground leading-relaxed">
              Create, mint, transfer, and manage digital fund assets with institutional-level compliance and privacy-preserving blockchain technology.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground bg-secondary/50 px-4 py-2 rounded-full">
              <Shield className="w-4 h-4 text-emerald-500" />
              Enterprise Security
            </div>
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground bg-secondary/50 px-4 py-2 rounded-full">
              <Zap className="w-4 h-4 text-amber-500" />
              Instant Settlement
            </div>
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground bg-secondary/50 px-4 py-2 rounded-full">
              <Users className="w-4 h-4 text-blue-500" />
              Multi-Party
            </div>
          </div>
        </div>

        {/* Auth & Onboarding Card - Central Focus */}
        <div className="mx-auto max-w-md mb-24 relative z-20 animate-in fade-in zoom-in-95 duration-700 delay-150">
          {/* Glow effect behind card */}
          <div className="absolute -inset-1 bg-gradient-to-r from-teal-400 to-blue-600 rounded-[2.5rem] blur opacity-20 dark:opacity-40" />

          <div className="glass-panel p-8 sm:p-10 rounded-[2rem] relative border border-white/20 shadow-2xl">
            {!user ? (
              <div className="text-center space-y-8">
                <div className="space-y-4">
                  <div className="mx-auto w-16 h-16 rounded-2xl bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center text-sky-600 dark:text-sky-400 mb-6 shadow-iner">
                    <Shield className="w-8 h-8" />
                  </div>
                  <h2 className="text-2xl font-bold">Welcome Back</h2>
                  <p className="text-muted-foreground">
                    Sign in with your enterprise ID to access the dashboard
                  </p>
                </div>

                <button
                  className="w-full h-14 rounded-xl font-semibold text-white shadow-lg shadow-sky-500/25 hover:shadow-sky-500/40 transition-all active:scale-95 flex items-center justify-center gap-3 bg-[linear-gradient(135deg,#2dd4bf_0%,#3b82f6_100%)] hover:opacity-90"
                  onClick={() => window.location.href = '/auth/login'}
                >
                  <Shield className="w-5 h-5" />
                  Sign In with Auth0
                </button>

                <p className="text-xs text-muted-foreground/60 font-medium">
                  Protected by Bank-Grade Security
                </p>
              </div>
            ) : (
              <div className="space-y-8">
                <div className="text-center space-y-2">
                  <div className="mx-auto w-16 h-16 rounded-full bg-gradient-to-tr from-teal-400 to-blue-500 p-[2px] mb-4">
                    <div className="w-full h-full rounded-full bg-white dark:bg-slate-900 flex items-center justify-center overflow-hidden">
                      {user.picture ? (
                        <img src={user.picture} alt={user.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-2xl font-bold text-sky-500">{user.name?.[0]}</span>
                      )}
                    </div>
                  </div>
                  <h2 className="text-2xl font-bold">Complete Setup</h2>
                  <p className="text-muted-foreground">
                    Allocating Party ID for <span className="font-semibold text-foreground">{user.name}</span>
                  </p>
                </div>

                <div className="bg-secondary/40 rounded-xl p-4 border border-border/50 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-1 w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-[10px]">
                      <Shield className="w-3 h-3" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold">Auth0 Verified</h4>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </div>
                  </div>
                  <div className="w-full h-[1px] bg-border/50" />
                  <div className="flex items-start gap-3">
                    <div className="mt-1 w-5 h-5 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[10px]">
                      <Loader2 className="w-3 h-3" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold">Party Allocation</h4>
                      <p className="text-xs text-muted-foreground">Waiting for confirmation...</p>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleOnboarding} className="space-y-6">
                  <div className="space-y-2">
                    <label htmlFor="email" className="text-sm font-medium ml-1">Confirm Email</label>
                    <input
                      id="email"
                      type="email"
                      value={user.email || email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={!!user.email || isOnboarding}
                      required
                      className="w-full h-12 rounded-xl bg-white/50 dark:bg-slate-900/50 border border-border focus:border-sky-500/30 focus:ring-4 focus:ring-sky-500/10 transition-all outline-none px-4"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full h-14 rounded-xl font-semibold text-white shadow-lg shadow-sky-500/25 hover:shadow-sky-500/40 transition-all active:scale-95 flex items-center justify-center gap-3 bg-[linear-gradient(135deg,#2dd4bf_0%,#3b82f6_100%)] disabled:opacity-80 disabled:cursor-not-allowed"
                    disabled={isOnboarding}
                  >
                    {isOnboarding ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Setting up...
                      </>
                    ) : (
                      <>
                        Connect to Network
                        <ArrowRight className="w-5 h-5" />
                      </>
                    )}
                  </button>
                </form>

                <div className="text-center">
                  <button
                    onClick={() => window.location.href = '/auth/logout'}
                    className="text-sm text-muted-foreground hover:text-destructive transition-colors"
                  >
                    Sign out and switch account
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Features Grid */}
        <div className="grid md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-8 duration-700 delay-300">
          {[
            {
              title: "Secure Authentication",
              desc: "Enterprise-grade security with Auth0 authentication and multi-factor protection.",
              icon: Shield,
              color: "blue"
            },
            {
              title: "Calastone Network",
              desc: "Built on Canton's privacy-preserving blockchain with Calastone institutional compliance.",
              icon: Zap,
              color: "amber"
            },
            {
              title: "Multi-Party System",
              desc: "Seamless token operations between multiple parties and organizations.",
              icon: Users,
              color: "indigo"
            }
          ].map((feature, i) => (
            <div key={i} className="glass-card p-6 rounded-2xl border border-white/20 hover:border-indigo-500/30 transition-all duration-300 hover:shadow-lg group">
              <div className={`w-12 h-12 rounded-xl bg-${feature.color}-50 dark:bg-${feature.color}-900/20 flex items-center justify-center text-${feature.color}-600 dark:text-${feature.color}-400 mb-4 group-hover:scale-110 transition-transform duration-300`}>
                <feature.icon className="w-6 h-6" />
              </div>
              <h3 className="font-semibold text-lg mb-2">{feature.title}</h3>
              <p className="text-muted-foreground text-sm">{feature.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={
      <div className="loading-container">
        <div className="loading-spinner"></div>
        <p className="mt-4 text-muted-foreground">Loading...</p>
      </div>
    }>
      <OnboardingContent />
    </Suspense>
  )
}