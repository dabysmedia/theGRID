import type { SelectHTMLAttributes } from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { fieldClass } from "@/components/ui/styles"

/**
 * Native <select> in the shared field style. Native on purpose: phones get
 * their own picker wheel, which beats any custom popup for long lists.
 * `className` styles the wrapper (width, margin); the select fills it.
 */
export function NativeSelect({
  className,
  size = "md",
  children,
  ...props
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & { size?: "sm" | "md" }) {
  return (
    <span
      data-slot="native-select"
      className={cn("relative inline-flex max-w-full min-w-0 align-middle", className)}
    >
      <select
        {...props}
        className={cn(
          fieldClass,
          "appearance-none truncate bg-background pr-8",
          size === "sm" && "min-h-9 px-2.5 text-xs md:text-xs",
        )}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  )
}
