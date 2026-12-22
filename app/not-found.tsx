import { Button, Flex, Heading, Text } from "@radix-ui/themes";
import Link from "next/link";

const NotFound = () => (
  <Flex direction="column" align="center" gap="3" py="9">
    <Heading>Page not found</Heading>
    <Text color="gray" align="center">
      This page doesn&apos;t exist, or you don&apos;t have access to it.
    </Text>
    <Button asChild>
      <Link href="/dashboard/groups">Back to your groups</Link>
    </Button>
  </Flex>
);

export default NotFound;
