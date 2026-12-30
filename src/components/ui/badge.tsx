import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-cohere-sm border px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary/90 text-primary-foreground shadow-sm hover:bg-primary/80",
        secondary:
          "border-border/50 bg-secondary/60 text-secondary-foreground backdrop-blur-sm hover:bg-secondary/80",
        // Statuses are tinted, so they never look like a button.
        success: "border-transparent bg-cohere-deep-green/10 text-cohere-deep-green",
        info: "border-transparent bg-cohere-action-blue/10 text-cohere-action-blue",
        warning: "border-transparent bg-cohere-coral/20 text-foreground",
        destructive: "border-transparent bg-destructive/15 text-destructive",
        outline:
          "border-border/60 bg-card/40 text-foreground backdrop-blur-sm",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
