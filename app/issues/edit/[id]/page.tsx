import { notFound } from "next/navigation";
import IssueFormLoader from "@/app/issues/_components/IssueFormLoader";
import prisma from "@/prisma/client";

const EditIssuePage = async (props: { params: Promise<{ id: string }> }) => {
  const issue = await prisma.issue.findUnique({
    where: { id: parseInt((await props.params).id) },
  });
  if (!issue) notFound();

  return <IssueFormLoader groupId={issue.groupId} issue={issue} />;
};

export default EditIssuePage;
