import { Link as RadixLink } from "@radix-ui/themes";
import NextLink from "next/link";

type CustomLinkProps = {
  href: string;
  children: string;
};

const CustomLink = ({ href, children }: CustomLinkProps) => (
  <RadixLink asChild color="gray" highContrast>
    <NextLink href={href}>{children}</NextLink>
  </RadixLink>
);

export default CustomLink;
