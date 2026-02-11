import { LucideIcon, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

interface StatCardProps {
    title: string
    value: string
    icon: LucideIcon
    trend?: string
    trendUp?: boolean
    description?: string
    color?: string // 'indigo' | 'violet' | 'emerald' | 'rose'
    className?: string
    delay?: number
}

const colorMap: Record<string, { bg: string, text: string, iconBg: string }> = {
    indigo: { bg: 'bg-indigo-50 dark:bg-indigo-900/10', text: 'text-indigo-600 dark:text-indigo-400', iconBg: 'bg-indigo-100 dark:bg-indigo-900/30' },
    violet: { bg: 'bg-violet-50 dark:bg-violet-900/10', text: 'text-violet-600 dark:text-violet-400', iconBg: 'bg-violet-100 dark:bg-violet-900/30' },
    emerald: { bg: 'bg-emerald-50 dark:bg-emerald-900/10', text: 'text-emerald-600 dark:text-emerald-400', iconBg: 'bg-emerald-100 dark:bg-emerald-900/30' },
    rose: { bg: 'bg-rose-50 dark:bg-rose-900/10', text: 'text-rose-600 dark:text-rose-400', iconBg: 'bg-rose-100 dark:bg-rose-900/30' },
    amber: { bg: 'bg-amber-50 dark:bg-amber-900/10', text: 'text-amber-600 dark:text-amber-400', iconBg: 'bg-amber-100 dark:bg-amber-900/30' },
}

export function StatCard({
    title,
    value,
    icon: Icon,
    trend,
    trendUp = true,
    description,
    color = 'indigo',
    className,
    delay = 0
}: StatCardProps) {
    const styles = colorMap[color] || colorMap.indigo

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay, duration: 0.4 }}
            className={cn(
                "glass-card p-6 rounded-[2rem] relative overflow-hidden group hover:shadow-lg transition-all duration-300",
                className
            )}
        >
            <div className="flex justify-between items-start mb-4">
                <div className={cn("p-3 rounded-2xl transition-colors duration-300", styles.iconBg)}>
                    <Icon className={cn("w-6 h-6", styles.text)} strokeWidth={2.5} />
                </div>
                {trend && (
                    <div className={cn(
                        "flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full",
                        trendUp ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400"
                    )}>
                        {trendUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                        {trend}
                    </div>
                )}
            </div>

            <div>
                <h3 className="text-muted-foreground font-medium text-sm mb-1 ml-1">{title}</h3>
                <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-bold tracking-tight text-foreground">{value}</span>
                </div>
                {description && (
                    <p className="text-xs text-muted-foreground mt-2 ml-1 opacity-80">{description}</p>
                )}
            </div>

            {/* Decorative Blob */}
            <div className={cn(
                "absolute -bottom-6 -right-6 w-24 h-24 rounded-full opacity-0 group-hover:opacity-10 transition-opacity duration-500 blur-2xl",
                styles.bg.replace('/10', '')
            )} />
        </motion.div>
    )
}
