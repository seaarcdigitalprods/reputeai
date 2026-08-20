import type { LabelHTMLAttributes } from 'react';

import { cn } from '@/components/ui/cn';

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('mb-1.5 block text-[0.8125rem] font-semibold text-foreground', className)}
      {...props}
    />
  );
}
