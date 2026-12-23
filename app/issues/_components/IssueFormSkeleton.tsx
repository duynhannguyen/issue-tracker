import { Skeleton } from "@/app/_components";

const IssueFormSkeleton = () => (
  <div className="space-y-4 p-4">
    <Skeleton height="2rem" />
    <Skeleton height="2rem" width="8rem" />
    <Skeleton height="20rem" />
    <Skeleton height="2rem" width="8rem" />
  </div>
);

export default IssueFormSkeleton;
