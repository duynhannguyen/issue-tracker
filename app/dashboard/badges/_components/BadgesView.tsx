"use client";

import {
  Badge,
  Button,
  Dialog,
  Flex,
  Heading,
  SegmentedControl,
  Text,
} from "@radix-ui/themes";
import { useMemo, useState } from "react";
import type { BadgeStatus, UserBadgesReport } from "@/lib/badges";
import {
  BADGE_CATEGORIES,
  type BadgeCategoryId,
} from "@/lib/badgesConstants";
import BadgeArt from "./BadgeArt";

type StatusFilter = "all" | "unlocked" | "locked";

type Props = {
  report: UserBadgesReport;
  readOnly?: boolean;
};

const BadgesView = ({ report, readOnly = false }: Props) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<BadgeCategoryId | "all">(
    "all",
  );
  const [selected, setSelected] = useState<BadgeStatus | null>(null);

  const visibleCategories = useMemo(() => {
    return BADGE_CATEGORIES.filter(
      (cat) => categoryFilter === "all" || cat.id === categoryFilter,
    )
      .map((cat) => {
        const items = report.badges.filter((b) => {
          if (b.category !== cat.id) return false;
          if (statusFilter === "unlocked" && !b.unlocked) return false;
          if (statusFilter === "locked" && b.unlocked) return false;
          return true;
        });
        const summary = report.categories.find((c) => c.id === cat.id);
        return {
          ...cat,
          items,
          unlocked: summary?.unlocked ?? 0,
          total: summary?.total ?? 0,
        };
      })
      .filter((cat) => cat.items.length > 0);
  }, [report, statusFilter, categoryFilter]);

  const selectedCategory = selected
    ? BADGE_CATEGORIES.find((c) => c.id === selected.category)
    : undefined;

  return (
    <div className="space-y-6">
      {/* Summary panel */}
      <section aria-label="Badge summary" className="panel space-y-4 p-5">
        <Flex
          justify="between"
          align={{ initial: "start", sm: "center" }}
          direction={{ initial: "column", sm: "row" }}
          gap="4"
        >
          <div className="space-y-1">
            <Flex align="baseline" gap="2">
              <p
                data-testid="unlocked-count"
                className="text-4xl font-bold tracking-tight"
              >
                {report.unlockedCount}
              </p>
              <Text size="4" color="gray" weight="medium">
                / {report.totalCount} unlocked
              </Text>
            </Flex>
            <Text as="p" size="2" color="gray">
              {report.unlockedCount === 0
                ? readOnly
                  ? "No badges earned yet."
                  : "Close an issue or post a comment to earn your first badge."
                : `${report.percent}% of the collection earned across ${BADGE_CATEGORIES.length} categories.`}
            </Text>
          </div>

          <SegmentedControl.Root
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as StatusFilter)}
          >
            <SegmentedControl.Item value="all">
              All ({report.totalCount})
            </SegmentedControl.Item>
            <SegmentedControl.Item value="unlocked">
              Earned ({report.unlockedCount})
            </SegmentedControl.Item>
            <SegmentedControl.Item value="locked">
              Locked ({report.totalCount - report.unlockedCount})
            </SegmentedControl.Item>
          </SegmentedControl.Root>
        </Flex>

        {/* Overall progress bar */}
        <div
          role="progressbar"
          aria-valuenow={report.unlockedCount}
          aria-valuemin={0}
          aria-valuemax={report.totalCount}
          aria-label="Badges earned"
          className="h-2.5 w-full overflow-hidden rounded-full bg-[--gray-4]"
        >
          <div
            className="h-full rounded-full bg-[--accent-9] transition-[width] duration-300"
            style={{ width: `${report.percent}%` }}
          />
        </div>

        {/* Category filter chips */}
        <Flex gap="2" wrap="wrap">
          <Button
            size="1"
            variant={categoryFilter === "all" ? "solid" : "soft"}
            color={categoryFilter === "all" ? undefined : "gray"}
            onClick={() => setCategoryFilter("all")}
          >
            All categories
          </Button>
          {BADGE_CATEGORIES.map((cat) => {
            const summary = report.categories.find((c) => c.id === cat.id);
            const active = categoryFilter === cat.id;
            return (
              <Button
                key={cat.id}
                size="1"
                variant={active ? "solid" : "soft"}
                color={active ? undefined : "gray"}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label}
                <span className="opacity-70">
                  {summary?.unlocked ?? 0}/{summary?.total ?? 0}
                </span>
              </Button>
            );
          })}
        </Flex>
      </section>

      {/* Closest next badges */}
      {statusFilter !== "unlocked" &&
        categoryFilter === "all" &&
        report.nextUp.length > 0 && (
          <section aria-labelledby="next-up-heading" className="space-y-3">
            <Heading as="h2" size="3" id="next-up-heading">
              Closest to unlocking
            </Heading>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {report.nextUp.map((badge) => (
                <button
                  key={badge.id}
                  type="button"
                  onClick={() => setSelected(badge)}
                  className="panel group flex items-center gap-3 p-3 text-left transition-colors hover:border-[--gray-8] hover:bg-[--gray-2]"
                >
                  <BadgeArt badge={badge} unlocked={false} size={60} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="truncate text-sm font-semibold">
                      {badge.title}
                    </div>
                    <Text as="p" size="1" color="gray" className="line-clamp-1">
                      {badge.description}
                    </Text>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[--gray-4]">
                        <div
                          className="h-full rounded-full bg-[--accent-9]"
                          style={{
                            width: `${Math.round(badge.progress * 100)}%`,
                          }}
                        />
                      </div>
                      <Text size="1" color="gray" className="tabular-nums">
                        {badge.current}/{badge.target}
                      </Text>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

      {/* Categorized badge collection */}
      {visibleCategories.length === 0 ? (
        <div className="panel px-4 py-10 text-center">
          <Text color="gray">No badges match the current filter.</Text>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleCategories.map((cat) => (
            <section
              key={cat.id}
              aria-labelledby={`cat-${cat.id}`}
              className="space-y-3"
            >
              <Flex justify="between" align="baseline" gap="2" wrap="wrap">
                <div>
                  <Heading as="h2" size="4" id={`cat-${cat.id}`}>
                    {cat.label}
                  </Heading>
                  <Text as="p" size="2" color="gray">
                    {cat.description}
                  </Text>
                </div>
                <Badge color="gray" variant="soft" radius="full">
                  {cat.unlocked} / {cat.total}
                </Badge>
              </Flex>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {cat.items.map((badge) => {
                  const hiddenSecret = badge.secret && !badge.unlocked;
                  return (
                    <button
                      key={badge.id}
                      type="button"
                      onClick={() => setSelected(badge)}
                      className={`panel group flex flex-col items-center gap-2 overflow-hidden px-3 pb-3 pt-4 text-center transition-colors hover:border-[--gray-8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[--accent-8] ${
                        badge.unlocked ? "" : "opacity-85"
                      }`}
                    >
                      <BadgeArt
                        badge={badge}
                        unlocked={badge.unlocked}
                        size={104}
                      />

                      <div className="w-full space-y-1">
                        <div className="truncate text-sm font-semibold">
                          {hiddenSecret ? "Secret Badge" : badge.title}
                        </div>
                        <Text
                          as="p"
                          size="1"
                          color="gray"
                          className="line-clamp-2 min-h-[2rem]"
                        >
                          {hiddenSecret
                            ? (badge.hint ?? "Keep exploring to reveal this.")
                            : badge.description}
                        </Text>
                      </div>

                      {badge.unlocked ? (
                        <Badge color="amber" variant="soft" size="1" radius="full">
                          Earned
                        </Badge>
                      ) : (
                        <div className="w-full space-y-1 pt-0.5">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[--gray-4]">
                            <div
                              className="h-full rounded-full bg-[--gray-8]"
                              style={{
                                width: `${Math.round(badge.progress * 100)}%`,
                              }}
                            />
                          </div>
                          <Text size="1" color="gray" className="tabular-nums">
                            {hiddenSecret
                              ? "Hidden"
                              : `${badge.current} / ${badge.target}`}
                          </Text>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Zoomed badge detail dialog */}
      <Dialog.Root
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <Dialog.Content maxWidth="380px">
          {selected && (
            <div className="flex flex-col items-center gap-4 text-center">
              <BadgeArt
                badge={selected}
                unlocked={selected.unlocked}
                size={168}
                showcase
              />

              <div className="space-y-1.5">
                {selectedCategory && (
                  <Badge color="gray" variant="soft" radius="full">
                    {selectedCategory.label}
                  </Badge>
                )}
                <Dialog.Title size="5" className="!mb-0">
                  {selected.secret && !selected.unlocked
                    ? "Secret Badge"
                    : selected.title}
                </Dialog.Title>
                <Dialog.Description size="2" color="gray">
                  {selected.secret && !selected.unlocked
                    ? (selected.hint ?? "Keep exploring to reveal this.")
                    : selected.description}
                </Dialog.Description>
              </div>

              <div className="w-full space-y-2 rounded-lg border border-[--gray-6] bg-[--gray-2] p-3">
                <Flex justify="between" align="center">
                  <Text size="2" weight="medium">
                    Status
                  </Text>
                  {selected.unlocked ? (
                    <Badge color="amber" variant="solid" radius="full">
                      Earned
                    </Badge>
                  ) : (
                    <Text size="2" color="gray" className="tabular-nums">
                      {selected.secret
                        ? "Hidden until unlocked"
                        : `${selected.current} / ${selected.target}`}
                    </Text>
                  )}
                </Flex>
                {!(selected.secret && !selected.unlocked) && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[--gray-5]">
                    <div
                      className={`h-full rounded-full ${
                        selected.unlocked ? "bg-[--accent-9]" : "bg-[--gray-9]"
                      }`}
                      style={{
                        width: `${Math.round(selected.progress * 100)}%`,
                      }}
                    />
                  </div>
                )}
              </div>

              <Dialog.Close>
                <Button variant="soft" color="gray" className="w-full">
                  Close
                </Button>
              </Dialog.Close>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Root>
    </div>
  );
};

export default BadgesView;
