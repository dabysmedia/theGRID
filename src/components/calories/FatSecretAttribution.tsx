/**
 * FatSecret's Attribution Snippet, as their Attribution Policy gives it (the
 * anchor itself must not be modified, so styling sits on the wrapper). Shown
 * wherever FatSecret food data shows: search results, a barcode result, a
 * FatSecret food's portion view and a food log that holds one.
 */
export function FatSecretAttribution({ className }: { className?: string }) {
  return (
    <div
      className={
        "text-[10px] text-muted-foreground/60 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-muted-foreground " +
        (className ?? "")
      }
      dangerouslySetInnerHTML={{
        __html:
          '<!-- Begin fatsecret Platform API HTML Attribution Snippet -->\n<a href="https://platform.fatsecret.com">Powered by fatsecret Platform API</a>\n<!-- End fatsecret Platform API HTML Attribution Snippet -->',
      }}
    />
  )
}

/** True when any of these foods (search results, saved foods, log rows) came from FatSecret. */
export function showsFatSecret(
  foods: ReadonlyArray<{ source?: string; fatsecretFoodId?: string | null }>,
): boolean {
  return foods.some((food) => food.source === "fatsecret" || Boolean(food.fatsecretFoodId))
}
