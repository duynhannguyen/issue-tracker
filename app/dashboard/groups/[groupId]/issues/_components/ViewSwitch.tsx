import classNames from "classnames";
import Link from "next/link";
import { type IssueListQuery, issueQueryString } from "@/lib/issueQuery";

const VIEWS = [
  { view: "list", label: "List" },
  { view: "board", label: "Board" },
] as const;

/** Shows the issues as a table or as a board. */
const ViewSwitch = ({ query }: { query: IssueListQuery }) => (
  <nav aria-label="View">
    <ul className="panel flex overflow-hidden text-sm">
      {VIEWS.map(({ view, label }) => {
        const isActive = query.view === view;
        return (
          <li key={view}>
            <Link
              href={
                issueQueryString(query, { view, status: undefined, page: 1 }) ||
                "?"
              }
              aria-current={isActive ? "page" : undefined}
              className={classNames(
                "block px-3 py-1.5",
                isActive
                  ? "bg-[--gray-4] font-medium text-[--gray-12]"
                  : "text-[--gray-11] hover:bg-[--gray-2]"
              )}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  </nav>
);

export default ViewSwitch;
