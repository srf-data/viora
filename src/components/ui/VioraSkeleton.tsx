import React from 'react';

export const DashboardSkeleton: React.FC = () => {
  return (
    <div className="space-y-4 animate-fade-up">
      {/* Filters skeleton */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="viora-skeleton h-8 w-32 rounded-xl" />
        <div className="viora-skeleton h-8 w-40 rounded-xl" />
        <div className="viora-skeleton h-8 w-44 rounded-xl" />
      </div>

      {/* 3-Column Bento Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-12 lg:grid-cols-[268px_minmax(0,1fr)_258px] xl:grid-cols-[288px_minmax(0,1fr)_280px] gap-4 xl:gap-5">
        {/* Left */}
        <div className="md:col-span-5 lg:col-auto space-y-4">
          <div className="viora-skeleton aspect-[1.62/1] w-full rounded-[20px]" />
          <div className="viora-card p-3 grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex flex-col items-center gap-1.5 py-2">
                <div className="viora-skeleton w-8 h-8 rounded-lg" />
                <div className="viora-skeleton w-10 h-2.5" />
              </div>
            ))}
          </div>
          <div className="viora-card p-4 space-y-3">
            <div className="flex justify-between">
              <div className="viora-skeleton w-28 h-3.5" />
              <div className="viora-skeleton w-10 h-3.5" />
            </div>
            <div className="viora-skeleton w-40 h-3" />
            <div className="viora-skeleton w-full h-2 rounded-full" />
          </div>
        </div>

        {/* Center */}
        <div className="md:col-span-7 lg:col-auto space-y-4">
          <div className="grid grid-cols-2 2xl:grid-cols-4 gap-3.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="viora-card p-4 space-y-3">
                <div className="flex justify-between">
                  <div className="viora-skeleton w-8 h-8 rounded-xl" />
                  <div className="viora-skeleton w-16 h-5 rounded-full" />
                </div>
                <div className="space-y-1.5">
                  <div className="viora-skeleton w-24 h-6" />
                  <div className="viora-skeleton w-16 h-3" />
                </div>
              </div>
            ))}
          </div>

          <div className="viora-card p-5 space-y-4">
            <div className="flex justify-between">
              <div className="space-y-1.5">
                <div className="viora-skeleton w-40 h-4" />
                <div className="viora-skeleton w-52 h-3" />
              </div>
              <div className="viora-skeleton w-44 h-8 rounded-xl" />
            </div>
            <div className="viora-skeleton w-full h-[220px] rounded-xl" />
          </div>

          <div className="viora-card p-5 space-y-3">
            <div className="viora-skeleton w-36 h-4" />
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center justify-between py-2">
                <div className="flex items-center gap-3">
                  <div className="viora-skeleton w-8 h-8 rounded-lg" />
                  <div className="space-y-1.5">
                    <div className="viora-skeleton w-32 h-3.5" />
                    <div className="viora-skeleton w-24 h-2.5" />
                  </div>
                </div>
                <div className="viora-skeleton w-20 h-4" />
              </div>
            ))}
          </div>
        </div>

        {/* Right */}
        <div className="md:col-span-12 lg:col-auto space-y-4">
          <div className="viora-card p-5 space-y-4">
            <div className="viora-skeleton w-24 h-4" />
            <div className="viora-skeleton w-36 h-36 rounded-full mx-auto" />
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex justify-between">
                  <div className="viora-skeleton w-28 h-3.5" />
                  <div className="viora-skeleton w-16 h-3.5" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AppBootSkeleton: React.FC = () => {
  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-app)' }}>
      <aside
        className="hidden lg:flex w-[224px] xl:w-[240px] flex-col border-r p-4 space-y-6"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="viora-skeleton w-28 h-8 rounded-xl" />
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="viora-skeleton w-full h-9 rounded-xl" />
          ))}
        </div>
      </aside>
      <div className="flex-1 flex flex-col">
        <header
          className="h-[64px] px-6 flex items-center justify-between border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="viora-skeleton w-28 h-5" />
          <div className="flex items-center gap-2.5">
            <div className="viora-skeleton w-32 h-9 rounded-xl hidden md:block" />
            <div className="viora-skeleton w-24 h-9 rounded-xl" />
            <div className="viora-skeleton w-9 h-9 rounded-xl" />
          </div>
        </header>
        <main className="p-6 max-w-[1600px] w-full mx-auto">
          <DashboardSkeleton />
        </main>
      </div>
    </div>
  );
};
