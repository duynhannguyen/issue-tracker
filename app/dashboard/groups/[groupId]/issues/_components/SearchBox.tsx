import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { Button, TextField } from "@radix-ui/themes";
import Form from "next/form";
import Link from "next/link";
import {
  type IssueListQuery,
  issueQueryString,
  MAX_SEARCH_LENGTH,
} from "@/lib/issueQuery";

type Props = { query: IssueListQuery; action: string };

/** Searches the issues of the group. Works without JavaScript: it is a GET form. */
const SearchBox = ({ query, action }: Props) => {
  // The other settings travel as hidden fields. A new search starts at page 1.
  const kept = new URLSearchParams(
    issueQueryString({ ...query, q: undefined, page: 1 }, {})
  );

  return (
    <Form action={action} role="search" className="flex items-center gap-2">
      {Array.from(kept).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <TextField.Root
        name="q"
        defaultValue={query.q}
        placeholder="Search issues"
        aria-label="Search issues"
        maxLength={MAX_SEARCH_LENGTH}
        className="min-w-0 flex-1 md:w-72 md:flex-none"
      >
        <TextField.Slot>
          <MagnifyingGlassIcon aria-hidden />
        </TextField.Slot>
      </TextField.Root>
      <Button type="submit" variant="soft">
        Search
      </Button>
      {query.q && (
        <Link
          href={issueQueryString(query, { q: undefined, page: 1 }) || "?"}
          className="whitespace-nowrap text-sm text-[--gray-11] hover:underline"
        >
          Clear
        </Link>
      )}
    </Form>
  );
};

export default SearchBox;
