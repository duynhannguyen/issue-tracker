"use client";
import { Button, Heading, Text } from "@radix-ui/themes";
import { signIn } from "next-auth/react";
import { FcGoogle } from "react-icons/fc";

const HomePage = () => (
  <div className="panel mx-auto mt-10 flex max-w-md flex-col items-center gap-3 p-8 text-center">
    <Heading size="6">Welcome to Issue Tracker</Heading>
    <Text color="gray">
      Report issues, assign them, and see the progress of your group live.
    </Text>
    <Button
      size="3"
      variant="surface"
      color="gray"
      highContrast
      mt="3"
      className="w-full"
      onClick={() =>
        signIn("google", {
          redirect: false,
          callbackUrl: "/dashboard/groups",
        })
      }
    >
      <FcGoogle aria-hidden size={20} />
      Sign in with Google
    </Button>
  </div>
);

export default HomePage;
