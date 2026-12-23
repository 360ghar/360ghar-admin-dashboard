import { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { getErrorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'

interface ErrorStateProps {
  title?: string
  /** Explicit message; if omitted, derived from `error` via getErrorMessage. */
  description?: string
  error?: unknown
  onRetry?: () => void
  retryLabel?: string
  icon?: ReactNode
  /** `sm` for popovers and for a notice above cached data; `md` for full page sections. */
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Consistent error surface for failed queries — complements `<EmptyState>`
 * and `<LoadingState>`. Pass the RTK Query `error` and an `onRetry` (usually
 * the query's `refetch`).
 */
export function ErrorState({
  title = 'Something went wrong',
  description,
  error,
  onRetry,
  retryLabel = 'Try again',
  icon,
  size = 'md',
  className = '',
}: ErrorStateProps) {
  const isSm = size === 'sm'
  const message =
    description ??
    (error !== undefined
      ? getErrorMessage(error)
      : 'An unexpected error occurred. Please try again.')

  return (
    <Card role="alert" className={cn('border-destructive/30', className)}>
      <CardContent
        className={cn('flex flex-col items-center justify-center text-center', isSm ? 'gap-3 p-6' : 'gap-4 p-12')}
      >
        <div className={cn('text-destructive', isSm && '[&_svg]:h-8 [&_svg]:w-8')}>
          {icon ?? <AlertTriangle className="h-10 w-10" aria-hidden />}
        </div>
        <div className="space-y-2">
          <h3 className={cn('font-semibold', isSm ? 'text-base' : 'text-lg')}>{title}</h3>
          <p className="max-w-md text-sm text-muted-foreground">{message}</p>
        </div>
        {onRetry && (
          <Button type="button" variant="outline" onClick={onRetry} size={isSm ? 'sm' : 'default'} className="rounded-cohere-pill">
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
            {retryLabel}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
