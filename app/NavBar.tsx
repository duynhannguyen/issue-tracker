"use client";

import { Skeleton, UserAvatar } from "@/app/_components";
import { useUserBadgeSummary } from "@/app/_components/UserBadgeHoverCard";
import { Button, Container, DropdownMenu, Flex } from "@radix-ui/themes";
import classNames from "classnames";
import { signIn, signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Toaster } from "react-hot-toast";
import { FaBug } from "react-icons/fa6";
import NotificationMenu from "./_notifications/NotificationMenu";
import {
  syncPushSubscriptionWithSession,
  unsubscribeBrowserPush,
} from "./_notifications/pushClient";
import ThemeToggle from "./ThemeToggle";

const NavBar = () => {
  return (
    <nav
      aria-label="Main"
      className="border-b border-[--gray-6] bg-[--color-panel-solid] px-5 py-3"
    >
      <Container>
        <Flex justify="between" align="center" minHeight="32px">
          <Flex align="center" gap={{ initial: "3", sm: "5" }}>
            <Link
              href="/"
              aria-label="Issue Tracker"
              className="flex items-center gap-2 font-bold"
            >
              <FaBug aria-hidden />
              <span className="hidden sm:inline">Issue Tracker</span>
            </Link>
            <NavLinks />
          </Flex>
          <Flex align="center" gap={{ initial: "3", sm: "4" }}>
            <ThemeToggle />
            <NotificationMenu />
            <AuthStatus />
          </Flex>
        </Flex>
      </Container>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: "var(--color-panel-solid)",
            color: "var(--gray-12)",
            border: "1px solid var(--gray-6)",
          },
        }}
      />
    </nav>
  );
};

const NavLinks = () => {
  const currentPath = usePathname();
  const links = [
    { label: "Dashboard", href: "/dashboard/groups" },
    { label: "My week", href: "/dashboard/week" },
    { label: "Badges", href: "/dashboard/badges" },
    // trk installs on computers only, so a phone does not need the link.
    { label: "CLI", href: "/cli", className: "hidden sm:block" },
  ];
  return (
    <ul className="flex space-x-3 whitespace-nowrap sm:space-x-6">
      {links.map(({ label, href, className }) => (
        <li key={href} className={className}>
          <Link
            aria-current={currentPath === href ? "page" : undefined}
            className={classNames(
              "transition-colors hover:text-[--gray-12]",
              currentPath === href
                ? "font-medium text-[--gray-12]"
                : "text-[--gray-11]"
            )}
            href={href}
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
};

const AuthStatus = () => {
  const { status, data: session } = useSession();
  const { data: myBadges } = useUserBadgeSummary(
    status === "authenticated" ? session?.user.id : undefined,
  );

  useEffect(() => {
    void syncPushSubscriptionWithSession(status);
  }, [status, session?.user.id]);

  const handleSignOut = async () => {
    await unsubscribeBrowserPush({ notifyServer: true });
    await signOut({ callbackUrl: "/" });
  };

  if (status === "loading")
    return <Skeleton width="2rem" height="2rem" circle />;
  if (status === "unauthenticated")
    return (
      <Button
        onClick={() =>
          signIn("google", {
            redirect: false,
            callbackUrl: "/dashboard/groups",
          })
        }
      >
        Login
      </Button>
    );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button type="button" aria-label="Account" className="rounded-full">
          <UserAvatar
            name={session?.user.name}
            image={session?.user.image}
            size="2"
            frameTier={myBadges?.tier.id}
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Label>{session?.user.email}</DropdownMenu.Label>
        <DropdownMenu.Item asChild>
          <Link href="/dashboard/badges">
            Badges
            {myBadges ? ` (${myBadges.unlockedCount}/${myBadges.totalCount})` : ""}
          </Link>
        </DropdownMenu.Item>
        <DropdownMenu.Item asChild>
          <Link href="/settings/tokens">API tokens</Link>
        </DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => void handleSignOut()}>
          Log out
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};
export default NavBar;
