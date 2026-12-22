"use client";
import type { Status } from "@prisma/client";
import { Select } from "@radix-ui/themes";
import { usePathname, useRouter } from "next/navigation";
import { type IssueListQuery, issueQueryString } from "@/lib/issueQuery";

const ALL = "ALL"; // Radix Select has no empty value
const options: { label: string; value: Status | typeof ALL }[] = [
  { label: "All statuses", value: ALL },
  { label: "Open", value: "OPEN" },
  { label: "In progress", value: "IN_PROGRESS" },
  { label: "Closed", value: "CLOSED" },
];

const IssueStatusFilter = ({ query }: { query: IssueListQuery }) => {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Select.Root
      value={query.status ?? ALL}
      onValueChange={(value) => {
        const status = value === ALL ? undefined : (value as Status);
        router.push(pathname + issueQueryString(query, { status, page: 1 }));
      }}
    >
      <Select.Trigger aria-label="Filter by status" />
      <Select.Content>
        {options.map(({ label, value }) => (
          <Select.Item key={value} value={value}>
            {label}
          </Select.Item>
        ))}
      </Select.Content>
    </Select.Root>
  );
};

export default IssueStatusFilter;
