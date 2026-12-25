import * as React from 'react'
import { Filter, X } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetFooter } from './sheet'
import { Button } from './button'
import { Badge } from './badge'
import { ScrollArea } from './scroll-area'

interface MobileFiltersProps {
  children: React.ReactNode
  /** Number of active filters to display on badge */
  activeCount?: number
  /** Callback when clear all is clicked */
  onClear?: () => void
  /** Title for the filter sheet */
  title?: string
}

export function MobileFilters({
  children,
  activeCount = 0,
  onClear,
  title = 'Filters',
}: MobileFiltersProps) {
  const [open, setOpen] = React.useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="touch" className="gap-2">
          <Filter className="h-4 w-4" />
          <span>Filters</span>
          {activeCount > 0 && (
            <Badge variant="secondary" className="ml-1 h-5 min-w-[20px] px-1.5">
              {activeCount}
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="h-[85vh] rounded-t-xl flex flex-col p-0"
      >
        <SheetHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <div className="flex items-center justify-between">
            <SheetTitle>{title}</SheetTitle>
            {activeCount > 0 && onClear && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onClear}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="h-4 w-4 mr-1" />
                Clear all
              </Button>
            )}
          </div>
        </SheetHeader>

        <ScrollArea className="flex-1 px-6">
          <div className="py-4 space-y-4">
            {children}
          </div>
        </ScrollArea>

        <SheetFooter className="px-6 py-4 border-t shrink-0 bg-background">
          <Button
            onClick={() => setOpen(false)}
            className="w-full"
            size="touch"
          >
            Apply Filters
            {activeCount > 0 && (
              <Badge variant="secondary" className="ml-2 bg-primary-foreground/20">
                {activeCount}
              </Badge>
            )}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

/**
 * Filter section with label - use inside MobileFilters
 */
interface FilterSectionProps {
  label: string
  children: React.ReactNode
}

export function FilterSection({ label, children }: FilterSectionProps) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  )
}
