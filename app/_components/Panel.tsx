import { Flex, Heading } from "@radix-ui/themes";
import { type ReactNode, useId } from "react";

type Props = {
  title: ReactNode;
  /** Shown at the end of the title bar. */
  aside?: ReactNode;
  children: ReactNode;
};

/** A white section with a title bar. For one without a title, use `.panel`. */
const Panel = ({ title, aside, children }: Props) => {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="panel">
      <Flex
        justify="between"
        align="center"
        gap="3"
        className="border-b border-[--gray-6] px-4 py-3"
      >
        <Heading as="h2" size="3" id={headingId}>
          {title}
        </Heading>
        {aside}
      </Flex>
      {children}
    </section>
  );
};

export default Panel;
