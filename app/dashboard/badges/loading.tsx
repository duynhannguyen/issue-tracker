import { Skeleton } from "@/app/_components";

const BadgesLoading = () => (
  <div className="mx-auto max-w-5xl space-y-5">
    <div className="space-y-2">
      <Skeleton width="10rem" height="2rem" />
      <Skeleton width="20rem" height="1rem" />
    </div>
    <div className="panel space-y-4 p-5">
      <Skeleton width="12rem" height="2.5rem" />
      <Skeleton height="0.625rem" />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} width="5.5rem" height="1.5rem" />
        ))}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="panel flex flex-col items-center gap-3 p-4">
          <Skeleton width="5.5rem" height="5.5rem" circle />
          <Skeleton width="6rem" height="1rem" />
          <Skeleton width="8rem" height="0.75rem" />
        </div>
      ))}
    </div>
  </div>
);

export default BadgesLoading;
