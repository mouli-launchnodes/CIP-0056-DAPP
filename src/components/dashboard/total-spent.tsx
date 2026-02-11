import { motion } from 'framer-motion'
import { ArrowUpRight } from 'lucide-react'

export function TotalSpent() {
    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 }}
            className="glass-card p-8 rounded-[2rem] h-full flex flex-col justify-between"
        >
            <div className="flex justify-between items-start">
                <div>
                    <h3 className="text-lg font-bold">Total Spent</h3>
                    <p className="text-sm text-muted-foreground mt-1">Spent this week</p>
                    <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-3xl font-bold">$820.65</span>
                        <span className="text-rose-500 text-xs font-bold flex items-center">
                            <ArrowUpRight size={12} className="rotate-45" />
                            $605.00
                        </span>
                    </div>
                </div>
            </div>

            <div className="relative h-32 w-full mt-6">
                {/* Simple SVG Curve for "Total Spent" line chart */}
                <svg className="w-full h-full overflow-visible" viewBox="0 0 100 50" preserveAspectRatio="none">
                    <defs>
                        <linearGradient id="line-gradient" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#cbd5e1" />
                            <stop offset="50%" stopColor="#a3e635" />
                            <stop offset="100%" stopColor="#cbd5e1" />
                        </linearGradient>
                    </defs>

                    {/* Path */}
                    <motion.path
                        d="M0,45 C20,40 30,15 50,25 C70,35 80,10 100,20"
                        fill="none"
                        stroke="url(#line-gradient)"
                        strokeWidth="3"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 1.5, ease: "easeInOut" }}
                    />

                    {/* Points */}
                    <circle cx="0" cy="45" r="2" className="fill-slate-400" />
                    <circle cx="50" cy="25" r="2" className="fill-lime-400" />
                    <g transform="translate(35, 5)">
                        <rect width="30" height="12" rx="6" className="fill-lime-300 opacity-90" />
                        <text x="15" y="9" textAnchor="middle" fontSize="5" fontWeight="bold" fill="#365314">$680.00</text>
                        <line x1="15" y1="12" x2="15" y2="20" stroke="#bef264" strokeWidth="1" strokeDasharray="2,1" />
                    </g>
                    <circle cx="100" cy="20" r="2" className="fill-slate-400" />
                </svg>
            </div>

            <div className="flex justify-between text-xs text-muted-foreground font-medium mt-2">
                <span>Mon</span>
                <span>Tue</span>
                <span>Wed</span>
                <span>Thu</span>
                <span>Fri</span>
                <span>Sat</span>
                <span>Sun</span>
            </div>
        </motion.div>
    )
}
