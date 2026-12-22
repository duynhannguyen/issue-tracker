import IssueFormLoader from "../_components/IssueFormLoader";
import { Metadata } from "next";
import { ErrorMessage } from "@/app/_components";

const NewIssuePage = async (
  props: {
    searchParams: Promise<{
      [key: string]: string;
    }>;
  }
) => {
  const searchParams = await props.searchParams;
  const groupId = searchParams.group ? parseInt(searchParams.group) : NaN;
  if (!groupId) {
    return (
      <ErrorMessage>
        <div className="flex flex-col justify-center items-center gap-2 ">
          <span className=" font-semibold ">
            Failed to access the page, please go back to dashboard then try
            again
          </span>

          <a
            className="text-white border px-2 py-2 rounded-lg bg-primary/70 "
            href="/dashboard/groups"
          >
            Back to dashboard
          </a>
        </div>
      </ErrorMessage>
    );
  }
  return <IssueFormLoader />;
};

export const metadata: Metadata = {
  title: "Issue Tracker - New Issue",
  description: "Create new issue",
};

export default NewIssuePage;
