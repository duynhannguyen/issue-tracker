"use client";
import { PlusIcon } from "@radix-ui/react-icons";
import { Button, Flex, Popover } from "@radix-ui/themes";
import classNames from "classnames";
import { EmojiPicker } from "frimousse";
import { type CSSProperties, useRef, useState } from "react";
import { QUICK_REACTIONS, type ReactionSummary } from "@/lib/reactions";

const EMOJI_FONT_STYLE = {
  "--frimousse-emoji-font":
    '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif',
} as CSSProperties;

type Props = {
  commentId: number;
  reactions: ReactionSummary[];
  onToggle: (emoji: string) => Promise<void>;
};

const ReactionBar = ({ commentId, reactions, onToggle }: Props) => {
  const [open, setOpen] = useState(false);
  const inFlight = useRef(new Set<string>());

  const toggle = async (emoji: string) => {
    if (inFlight.current.has(emoji)) return;
    inFlight.current.add(emoji);
    try {
      await onToggle(emoji);
    } finally {
      inFlight.current.delete(emoji);
    }
  };

  const selectFromPicker = (emoji: string) => {
    setOpen(false);
    void toggle(emoji);
  };

  return (
    <Flex
      gap="1"
      wrap="wrap"
      align="center"
      mt="2"
      data-comment-id={commentId}
    >
      {reactions
        .filter((reaction) => reaction.count > 0)
        .map((reaction) => (
          <Button
            key={reaction.emoji}
            type="button"
            size="1"
            radius="full"
            variant={reaction.reactedByMe ? "soft" : "outline"}
            color={reaction.reactedByMe ? undefined : "gray"}
            title={reaction.names.join(", ") || undefined}
            aria-pressed={reaction.reactedByMe}
            aria-label={`${reaction.emoji} ${reaction.count}`}
            onClick={() => void toggle(reaction.emoji)}
          >
            <span className="emoji-font">{reaction.emoji}</span>
            <span>{reaction.count}</span>
          </Button>
        ))}

      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger>
          <Button
            type="button"
            size="1"
            radius="full"
            variant="outline"
            color="gray"
            aria-label="Add reaction"
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        </Popover.Trigger>
        <Popover.Content
          size="1"
          align="start"
          width="320px"
          maxWidth="calc(100vw - 1.5rem)"
        >
          <Flex
            gap="1"
            align="center"
            justify="between"
            pb="2"
            mb="2"
            className="border-b border-[--gray-6]"
          >
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`React with ${emoji}`}
                onClick={() => selectFromPicker(emoji)}
                className="emoji-font flex h-8 w-8 items-center justify-center rounded text-lg transition-colors hover:bg-[--accent-3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[--accent-8]"
              >
                {emoji}
              </button>
            ))}
          </Flex>

          <EmojiPicker.Root
            columns={8}
            style={EMOJI_FONT_STYLE}
            onEmojiSelect={({ emoji }) => selectFromPicker(emoji)}
            className="flex flex-col gap-2 bg-[--color-panel-solid] text-[--gray-12]"
          >
            <EmojiPicker.Search
              aria-label="Search emojis"
              className="w-full rounded border border-[--gray-6] bg-[--color-surface] px-2.5 py-1.5 text-sm text-[--gray-12] placeholder:text-[--gray-9] focus:border-[--accent-8] focus:outline-none"
            />
            <EmojiPicker.Viewport className="relative h-64 overflow-y-auto outline-none">
              <EmojiPicker.Loading className="flex h-full items-center justify-center text-sm text-[--gray-11]">
                Loading…
              </EmojiPicker.Loading>
              <EmojiPicker.Empty className="flex h-full items-center justify-center text-sm text-[--gray-11]">
                No emoji found.
              </EmojiPicker.Empty>
              <EmojiPicker.List
                components={{
                  CategoryHeader: ({ category, ...props }) => (
                    <div
                      {...props}
                      className="bg-[--color-panel-solid] px-2 py-1 text-xs font-medium text-[--gray-11]"
                    >
                      {category.label}
                    </div>
                  ),
                  Row: ({ children, ...props }) => (
                    <div {...props} className="flex">
                      {children}
                    </div>
                  ),
                  Emoji: ({ emoji, ...props }) => (
                    <button
                      {...props}
                      type="button"
                      className={classNames(
                        "flex h-9 w-9 items-center justify-center rounded text-lg transition-colors",
                        emoji.isActive && "bg-[--accent-3]"
                      )}
                    >
                      {emoji.emoji}
                    </button>
                  ),
                }}
              />
            </EmojiPicker.Viewport>
          </EmojiPicker.Root>
        </Popover.Content>
      </Popover.Root>
    </Flex>
  );
};

export default ReactionBar;
