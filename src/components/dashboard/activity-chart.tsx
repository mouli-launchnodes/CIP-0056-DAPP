import { motion } from 'framer-motion'
import { ArrowUpRight } from 'lucide-react'

export function ActivityChart() {
    // Mock data for bars
    const bars = [40, 65, 50, 85, 45, 60, 55]
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="glass-card p-6 rounded-[2rem] h-full flex flex-col"
        >
            <div className="flex justify-between items-start mb-6">
                <div>
                    <h3 className="text-lg font-bold text-foreground">Activity</h3>
                    <p className="text-sm text-muted-foreground mt-1">Worked this week</p>
                </div>
                <div className="flex gap-2">
                    <button className="p-2 rounded-xl bg-secondary hover:bg-secondary/80 transition-colors text-muted-foreground">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20v-6M6 20V10M18 20V4" /></svg>
                    </button>
                    <button className="p-2 rounded-xl bg-secondary hover:bg-secondary/80 transition-colors text-muted-foreground">
                        <ArrowUpRight size={16} />
                    </button>
                </div>
            </div>

            <div className="flex items-end gap-3 mb-8">
                <span className="text-4xl font-bold tracking-tight">186h</span>
                <span className="bg-lime-100 text-lime-700 dark:bg-lime-900/30 dark:text-lime-400 px-3 py-1 rounded-full text-xs font-bold mb-1">
                    +16:30h
                </span>
            </div>

            <div className="flex-1 flex items-end justify-between px-2 gap-2 sm:gap-4">
                {bars.map((height, i) => (
                    <div key={i} className="flex flex-col items-center gap-3 w-full">
                        <div className="w-full relative group h-32 flex items-end">
                            <motion.div
                                initial={{ height: 0 }}
                                animate={{ height: `${height}%` }}
                                transition={{ duration: 1, delay: i * 0.1, type: 'spring' }}
                                className={`w-full rounded-2xl transition-all duration-300 ${i === 3
                                        ? 'bg-lime-300 shadow-[0_0_20px_rgba(190,242,100,0.5)]'
                                        : 'bg-secondary hover:bg-primary/20'
                                    }`}
                            />
                        </div>
                        <span className="text-xs text-muted-foreground font-medium">{days[i]}</span>
                    </div>
                ))}
            </div>
        </motion.div>
    )
}
