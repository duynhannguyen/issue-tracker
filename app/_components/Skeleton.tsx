import ReactSkeleton, { type SkeletonProps } from "react-loading-skeleton";
import "react-loading-skeleton/dist/skeleton.css";

/** Gray tones from the theme, so that a skeleton also fits the dark page. */
const Skeleton = (props: SkeletonProps) => (
  <ReactSkeleton
    baseColor="var(--gray-4)"
    highlightColor="var(--gray-5)"
    {...props}
  />
);

export default Skeleton;
