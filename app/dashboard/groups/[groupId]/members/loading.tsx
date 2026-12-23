import { Skeleton } from "@/app/_components";

const LoadingMembers = () => (
  <div className="panel p-4">
    <Skeleton width="8rem" />
    <Skeleton count={3} height="3rem" />
  </div>
);

export default LoadingMembers;
