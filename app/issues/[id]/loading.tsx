import { Skeleton } from "@/app/_components";

const LoadingIssue = () => (
  <div className="space-y-4">
    <Skeleton width="8rem" />
    <div className="grid gap-4 md:grid-cols-5">
      <div className="panel p-5 md:col-span-4">
        <Skeleton height="2rem" width="60%" />
        <Skeleton count={4} />
      </div>
      <div className="panel self-start p-4">
        <Skeleton count={4} height="2rem" />
      </div>
    </div>
  </div>
);

export default LoadingIssue;
