import { Callout, Container, Heading, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/app/_components";
import { guardPage, requireUser } from "@/lib/access";
import { listApiTokens } from "@/lib/apiTokens";
import { isDemoUser } from "@/lib/demo";
import TokenForm from "./_components/TokenForm";
import TokenList from "./_components/TokenList";

export const metadata: Metadata = { title: "Issue Tracker | API tokens" };

const TokensPage = async () => {
  const user = await guardPage(requireUser());
  const tokens = await listApiTokens(user.id);

  return (
    <Container px="4" py="6">
      <div className="space-y-5">
        <div>
          <Heading as="h1" size="6" mb="2">
            API tokens
          </Heading>
          <Text color="gray">
            A token lets the trk command line, or an AI agent, work with your
            issues. It can read, create, edit and comment. It cannot delete.{" "}
            <Link
              href="/cli"
              className="text-[--accent-11] underline underline-offset-2"
            >
              How to set up trk
            </Link>
          </Text>
        </div>
        <Panel title="Create a token">
          {isDemoUser(user) ? (
            <div className="p-4">
              <Callout.Root color="orange">
                <Callout.Text>
                  API tokens are turned off in the demo.
                </Callout.Text>
              </Callout.Root>
            </div>
          ) : (
            <TokenForm />
          )}
        </Panel>
        <Panel title="Your tokens">
          <TokenList tokens={tokens} />
        </Panel>
      </div>
    </Container>
  );
};

export default TokensPage;
