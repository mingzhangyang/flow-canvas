import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

// FC4.4: one shape for "nothing here yet" in the galleries: an icon, what is
// missing, what to do about it, and at most one action.
export function EmptyState({ icon: Icon, title, children, action, className, testId }: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section
      data-testid={testId}
      className={cn('flex flex-col items-center gap-2 rounded-fc-lg border border-dashed border-border/80 bg-muted/25 px-6 py-8 text-center', className)}
    >
      <span aria-hidden="true" className="mb-1 flex size-10 items-center justify-center rounded-fc-md border border-border/70 bg-background/80 text-primary shadow-sm">
        <Icon className="size-[18px]" />
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {children ? <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">{children}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </section>
  );
}
