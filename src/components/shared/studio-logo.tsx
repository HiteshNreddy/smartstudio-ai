import Image from 'next/image'
import { cn } from '@/lib/utils'

interface StudioLogoProps {
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES = {
  sm: 'size-9 p-1',
  md: 'size-10 p-1',
  lg: 'size-12 p-1.5',
}

export function StudioLogo({ size = 'sm', className }: StudioLogoProps) {
  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-accent-600/35 bg-black shadow-xs',
        SIZE_CLASSES[size],
        className
      )}
    >
      <Image
        src="/muzico-logo.webp"
        alt="Muzico Studios logo"
        width={48}
        height={48}
        priority
        className="h-full w-full object-contain"
      />
    </div>
  )
}
