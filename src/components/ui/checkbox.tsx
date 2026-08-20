import type { InputHTMLAttributes } from 'react';

import { cn } from '@/components/ui/cn';

/**
 * Styled native checkbox. Uses `accent-brand` (the same brand accent the design
 * mockup applies to `input[type=checkbox]`) rather than a Radix dependency, so
 * it stays a controlled `<input>` that works inside clickable table rows.
 */
export function Checkbox({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type="checkbox"
      className={cn('size-4 cursor-pointer rounded accent-brand', className)}
      {...props}
    />
  );
}
