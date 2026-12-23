import { Skeleton } from "@/app/_components";

const LoadingOverview = () => (
  <div className="space-y-5">
    <Skeleton width="10rem" height="2rem" />
    <div className="panel p-4">
      <Skeleton height="5.5rem" />
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      {[1, 2, 3].map((group) => (
        <div key={group} className="panel p-4">
          <Skeleton count={3} />
        </div>
      ))}
    </div>
  </div>
);

export default LoadingOverview;
