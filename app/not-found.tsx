import { Button, Heading, Text } from "@radix-ui/themes";
import Link from "next/link";

const NotFound = () => (
  <div className="panel mx-auto mt-10 flex max-w-md flex-col items-center gap-3 p-8 text-center">
    <Heading>Page not found</Heading>
    <Text color="gray">
      This page doesn&apos;t exist, or you don&apos;t have access to it.
    </Text>
    <Button asChild mt="3">
      <Link href="/dashboard/groups">Back to your groups</Link>
    </Button>
  </div>
);

export default NotFound;
