import { TrendingUp } from 'lucide-react';

export function ReputeAiMark({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-extrabold tracking-[-0.02em]">
      <span
        className="grid size-8 place-items-center rounded-[9px] bg-[#6b61e5] text-white shadow-sm"
        aria-hidden="true"
      >
        <TrendingUp className="size-[18px]" strokeWidth={2.5} />
      </span>
      <span className={dark ? 'text-white' : 'text-foreground'}>ReputeAI</span>
    </span>
  );
}
