"use client";
import { TabNav } from "@radix-ui/themes";
import Link from "next/link";
import { usePathname } from "next/navigation";

const GroupTabs = ({ groupId }: { groupId: number }) => {
  const pathname = usePathname();
  const base = `/dashboard/groups/${groupId}`;
  const tabs = [
    { label: "Issues", href: `${base}/issues` },
    { label: "Members", href: `${base}/members` },
  ];

  return (
    <TabNav.Root aria-label="Group">
      {tabs.map(({ label, href }) => (
        <TabNav.Link key={href} asChild active={pathname.startsWith(href)}>
          <Link href={href}>{label}</Link>
        </TabNav.Link>
      ))}
    </TabNav.Root>
  );
};

export default GroupTabs;
