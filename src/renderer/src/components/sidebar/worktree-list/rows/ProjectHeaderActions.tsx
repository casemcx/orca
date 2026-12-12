import React from 'react'
import { cn } from '@/lib/class-names'

// Always visible and in flow, so long titles truncate instead of hiding under the controls. Self-stretch keeps the gutter from arming a drag.
export const PROJECT_HEADER_ACTIONS_CLASS_NAME =
  'flex shrink-0 cursor-pointer items-center gap-0.5 self-stretch'

export function ProjectHeaderActions({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>): React.JSX.Element {
  return (
    <div
      data-repo-header-actions=""
      className={cn(PROJECT_HEADER_ACTIONS_CLASS_NAME, className)}
      {...props}
    />
  )
}
