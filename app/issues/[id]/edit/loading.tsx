import { Skeleton } from "@/app/_components";
import IssueFormSkeleton from "../../_components/IssueFormSkeleton";

const LoadingEditIssue = () => (
  <div className="space-y-4">
    <Skeleton width="8rem" />
    <Skeleton width="10rem" height="2rem" />
    <div className="panel">
      <IssueFormSkeleton />
    </div>
  </div>
);

export default LoadingEditIssue;
