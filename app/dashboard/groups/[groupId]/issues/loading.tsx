import { Skeleton } from "@/app/_components";

const LoadingIssues = () => (
  <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {[1, 2, 3, 4].map((tile) => (
        <div key={tile} className="panel px-4 py-3">
          <Skeleton height="3rem" />
        </div>
      ))}
    </div>
    <div className="panel p-4">
      <Skeleton count={6} height="2.5rem" />
    </div>
  </div>
);

export default LoadingIssues;
