"use client";

import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { Button, TextField } from "@radix-ui/themes";
import Form from "next/form";
import Link from "next/link";
import { useState } from "react";
import {
  type IssueListQuery,
  issueQueryString,
  MAX_SEARCH_LENGTH,
} from "@/lib/issueQuery";

type Props = { query: IssueListQuery; action: string };

/** Searches the issues of the group. It is a GET form, so the URL holds the search. */
const SearchBox = ({ query, action }: Props) => {
  // Next keeps this component when only the search text in the URL changes, and
  // an input does not follow `defaultValue`. So the text is state, and it
  // follows the URL again after Clear, Back or a new search.
  const [text, setText] = useState(query.q ?? "");
  const [urlText, setUrlText] = useState(query.q);
  if (query.q !== urlText) {
    setUrlText(query.q);
    setText(query.q ?? "");
  }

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
        value={text}
        onChange={(event) => setText(event.target.value)}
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
