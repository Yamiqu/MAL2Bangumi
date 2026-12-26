// Adapted from shadcn/ui Button (MIT).
import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

const variants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-normal transition-colors disabled:opacity-45 disabled:cursor-not-allowed [&_svg]:shrink-0 [&_svg]:size-[17px]',
  {
    variants: {
      variant: { default: 'primary', outline: 'outline-btn', ghost: 'ghost' },
      size: {
        default: 'min-h-10 px-4 text-sm',
        sm: 'min-h-8 px-3 text-[13px]',
        icon: 'size-9',
        lg: 'min-h-11 px-6 text-[15px]',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)
export function Button({
  variant,
  size,
  className,
  asChild = false,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'button'
  return <Component className={twMerge(clsx(variants({ variant, size }), className))} {...props} />
}
