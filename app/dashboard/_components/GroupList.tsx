import Link from "next/link";
import { guardPage, requireUser } from "@/lib/access";
import { listMyGroups } from "@/lib/groups";

const GroupList = async () => {
  const user = await guardPage(requireUser());
  const groups = await listMyGroups(user.id);

  return (
    <ul className="flex flex-wrap gap-2">
      {groups.map((group) => (
        <li
          key={group.id}
          style={{ backgroundColor: group.color }}
          className="group-link"
        >
          <Link
            className="inline-block h-full w-full"
            href={`/dashboard/groups/${group.id}/issues`}
          >
            {group.name}
          </Link>
        </li>
      ))}
    </ul>
  );
};
export default GroupList;
