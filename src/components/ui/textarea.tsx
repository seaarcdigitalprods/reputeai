import type { TextareaHTMLAttributes } from 'react';

import { cn } from '@/components/ui/cn';

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full resize-y rounded-lg border bg-panel px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-faint disabled:cursor-not-allowed disabled:bg-background',
        className,
      )}
      {...props}
    />
  );
}
