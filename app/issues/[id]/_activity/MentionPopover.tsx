"use client";
import classNames from "classnames";
import { useEffect, useRef } from "react";
import MemberBadgeAvatar from "@/app/_components/MemberBadgeAvatar";
import type { MemberDto } from "@/lib/groups";

type Props = {
  members: MemberDto[];
  activeIndex: number;
  onSelect: (member: MemberDto) => void;
};

const MentionPopover = ({ members, activeIndex, onSelect }: Props) => {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  return (
    <div
      role="listbox"
      aria-label="Mention a member"
      className="absolute bottom-full left-0 z-20 mb-1 max-h-56 w-64 max-w-full overflow-y-auto rounded-[8px] border border-[--gray-6] bg-[--color-panel-solid] p-1 shadow-md"
    >
      {members.map((member, index) => {
        const isActive = index === activeIndex;
        const label = member.name || member.email || "Someone";
        return (
          <button
            key={member.id}
            ref={isActive ? activeRef : undefined}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(member)}
            className={classNames(
              "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-[--gray-12]",
              isActive ? "bg-[--accent-a3]" : "hover:bg-[--gray-a3]"
            )}
          >
            <MemberBadgeAvatar
              userId={member.id}
              name={label}
              image={member.image}
            />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
};

export default MentionPopover;
