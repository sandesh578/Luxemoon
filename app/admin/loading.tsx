export default function AdminLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-hidden="true">
      <div className="flex justify-between items-center">
        <div className="space-y-2">
          <div className="h-3 w-36 bg-stone-200 rounded-full" />
          <div className="h-8 w-56 bg-stone-200 rounded-xl" />
        </div>
        <div className="h-10 w-36 bg-stone-200 rounded-xl" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 bg-white rounded-2xl border border-stone-200 p-4" />
        ))}
      </div>
      <div className="h-96 bg-white rounded-2xl border border-stone-200" />
    </div>
  );
}
