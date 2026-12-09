import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"
import { fieldClass } from "@/components/ui/styles"

function Input({ className, type, inputMode, ...props }: React.ComponentProps<"input">) {
  const tabular =
    type === "number" ||
    type === "time" ||
    type === "datetime-local" ||
    type === "date"
  const resolvedInputMode =
    inputMode ?? (type === "number" ? "decimal" : undefined)
  return (
    <InputPrimitive
      type={type}
      inputMode={resolvedInputMode}
      data-slot="input"
      className={cn(
        fieldClass,
        "h-10 py-2 font-sans tracking-normal file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground disabled:pointer-events-none",
        tabular && "tabular-nums",
        className
      )}
      {...props}
    />
  )
}

export { Input }
