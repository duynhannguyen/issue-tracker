"use client";
import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type IssueFormType from "./IssueForm";
import IssueFormSkeleton from "./IssueFormSkeleton";

// The markdown editor touches `navigator` on import, so it only loads in the browser.
const IssueForm = dynamic(() => import("./IssueForm"), {
  ssr: false,
  loading: () => <IssueFormSkeleton />,
});

const IssueFormLoader = (props: ComponentProps<typeof IssueFormType>) => (
  <IssueForm {...props} />
);

export default IssueFormLoader;
