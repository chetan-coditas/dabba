export function Banner({ error, notice }: { error?: string; notice?: string }) {
  if (!error && !notice) return null;

  return (
    <div
      className={
        error
          ? "mb-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          : "mb-4 rounded-md border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-800"
      }
    >
      {error ?? notice}
    </div>
  );
}
