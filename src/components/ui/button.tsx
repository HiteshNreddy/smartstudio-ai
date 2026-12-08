import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-xs font-semibold whitespace-nowrap transition-all duration-150 outline-none select-none cursor-pointer focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/25 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-xs hover:bg-accent-300',
        outline:
          'border-border-default bg-bg-surface text-text-primary hover:bg-bg-elevated hover:border-border-strong aria-expanded:bg-bg-elevated',
        secondary:
          'border-border-subtle bg-bg-surface text-text-secondary hover:bg-bg-hover hover:text-text-primary aria-expanded:bg-bg-hover',
        ghost:
          'text-text-secondary hover:bg-bg-hover hover:text-text-primary aria-expanded:bg-bg-hover',
        destructive:
          'border-status-error/30 bg-status-error/12 text-status-error hover:bg-status-error/20 focus-visible:border-status-error focus-visible:ring-status-error/25',
        link: 'text-accent-400 underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 gap-2 px-3.5 text-xs',
        xs: "h-7 gap-1 px-2 text-[11px] [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-8 gap-1.5 px-3 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-10 gap-2 px-4 text-sm',
        icon: 'size-9',
        'icon-xs': "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
