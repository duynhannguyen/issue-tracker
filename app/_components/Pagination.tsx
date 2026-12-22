import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DoubleArrowLeftIcon,
  DoubleArrowRightIcon,
} from "@radix-ui/react-icons";
import { Flex, IconButton, Text } from "@radix-ui/themes";
import Link from "next/link";
import {
  type IssueListQuery,
  issueQueryString,
  PAGE_SIZE,
} from "@/lib/issueQuery";

type Props = { query: IssueListQuery; itemCount: number };

const Pagination = ({ query, itemCount }: Props) => {
  const pageCount = Math.ceil(itemCount / PAGE_SIZE);
  if (pageCount <= 1) return null;

  const { page } = query;
  const buttons = [
    { label: "First page", to: 1, icon: <DoubleArrowLeftIcon /> },
    { label: "Previous page", to: page - 1, icon: <ChevronLeftIcon /> },
    { label: "Next page", to: page + 1, icon: <ChevronRightIcon /> },
    { label: "Last page", to: pageCount, icon: <DoubleArrowRightIcon /> },
  ];

  return (
    <Flex align="center" gap="2" asChild>
      <nav aria-label="Pages">
        <Text size="2">
          Page {page} of {pageCount}
        </Text>
        {buttons.map(({ label, to, icon }) =>
          to < 1 || to > pageCount || to === page ? (
            <IconButton
              key={label}
              color="gray"
              variant="soft"
              disabled
              aria-label={label}
            >
              {icon}
            </IconButton>
          ) : (
            <IconButton key={label} color="gray" variant="soft" asChild>
              <Link
                href={issueQueryString(query, { page: to }) || "?"}
                aria-label={label}
              >
                {icon}
              </Link>
            </IconButton>
          )
        )}
      </nav>
    </Flex>
  );
};

export default Pagination;
