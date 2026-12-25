import { LoadingState } from '@/components/ui/loading-state'

interface PageLoadingProps {
  rows?: number
  fullScreen?: boolean
}

export function PageLoading({ rows = 5, fullScreen = true }: PageLoadingProps) {
  return (
    <div className={fullScreen ? 'flex min-h-screen items-center justify-center' : 'w-full'}>
      <LoadingState type="card" rows={rows} className={fullScreen ? 'w-full max-w-2xl' : 'w-full'} />
    </div>
  )
}
