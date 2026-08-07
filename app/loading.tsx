export default function Loading() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background text-foreground" aria-live="polite">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="size-2 animate-pulse rounded-full bg-primary" aria-hidden="true" />
        Preparing Your Care Room…
      </div>
    </main>
  );
}
