import React from "react";
import prisma from "@/prisma/client";
import { notFound } from "next/navigation";
import IssueFormLoader from "@/app/issues/_components/IssueFormLoader";

type EditIssuePageProps = {
  params: Promise<{ id: string }>;
};

const EditIssuePage = async (props: EditIssuePageProps) => {
  const params = await props.params;
  const issue = await prisma.issue.findUnique({
    where: { id: parseInt(params.id) },
  });

  if (!issue) notFound();
  const assignee = await prisma.user.findMany({
    where: { id: issue?.assignedToUserId ?? undefined },
  });

  return (
    <IssueFormLoader
      issue={issue}
      assignee={assignee ?? undefined}
    />
  );
};

export default EditIssuePage;
