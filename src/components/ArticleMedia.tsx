import { useState } from 'react';
import { BookOpen } from 'lucide-react';

interface ArticleMediaProps {
  src?: string;
  alt: string;
  industry: string;
  aspectClassName?: string;
  className?: string;
}

export function ArticleMedia({
  src,
  alt,
  industry,
  aspectClassName = 'aspect-[4/3]',
  className = '',
}: ArticleMediaProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`relative flex flex-col justify-between bg-[#EFE9DF] border border-[var(--color-rule)] p-5 overflow-hidden ${aspectClassName} ${className}`}
        aria-label={alt}
      >
        <div className="flex items-center justify-between text-xs font-medium tracking-wider uppercase text-[var(--color-ink-muted)]">
          <span>ChronicleAI Wire</span>
          <BookOpen className="w-4 h-4 text-[var(--color-ink-muted)]/70" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <div className="w-10 h-px bg-[var(--color-crimson)]" />
          <p className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)] leading-snug">
            {industry}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#EBE5DA] ${aspectClassName} ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
      />
    </div>
  );
}
