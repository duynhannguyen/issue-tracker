import { Flex } from "@radix-ui/themes";
import Link from "next/link";
import { FaUserGroup } from "react-icons/fa6";

const SideBar = () => (
  <Flex direction="column" asChild>
    <nav aria-label="Dashboard">
      <Link
        className="flex items-center gap-2 rounded-lg px-2 py-1 transition-colors duration-200 hover:bg-gray-200"
        href="/dashboard/groups"
      >
        <FaUserGroup aria-hidden />
        Groups
      </Link>
    </nav>
  </Flex>
);

export default SideBar;
