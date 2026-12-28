"use client";
import { Badge, Button, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/app/_components";
import type { ApiTokenDto, TokenState } from "@/lib/apiTokensConstants";

const STATES = {
  active: { label: "Active", color: "green" },
  expired: { label: "Expired", color: "gray" },
  revoked: { label: "Revoked", color: "red" },
} as const satisfies Record<TokenState, object>;

// A fixed time zone, so the server and the browser write the same day.
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const day = (iso: string) => dateFormatter.format(new Date(iso));

const TokenList = ({ tokens }: { tokens: ApiTokenDto[] }) => {
  const router = useRouter();

  if (tokens.length === 0) {
    return (
      <div className="p-4">
        <Text color="gray">No tokens yet</Text>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[--gray-6]">
      {tokens.map((token) => (
        <li key={token.id}>
          <Flex justify="between" align="center" gap="3" className="px-4 py-3">
            <div className="min-w-0 space-y-1">
              <Flex align="center" gap="2" wrap="wrap">
                <Text weight="medium" className="break-all">
                  {token.name}
                </Text>
                <Badge color={STATES[token.state].color}>
                  {STATES[token.state].label}
                </Badge>
              </Flex>
              <Text as="p" size="1" color="gray">
                <code>{token.preview}…</code> · Created {day(token.createdAt)} ·
                Expires {day(token.expiresAt)} ·{" "}
                {token.lastUsedAt
                  ? `Last used ${day(token.lastUsedAt)}`
                  : "Never used"}
              </Text>
            </div>
            {token.state === "active" && (
              <ConfirmDialog
                trigger={
                  <Button
                    variant="soft"
                    color="red"
                    aria-label={`Revoke ${token.name}`}
                  >
                    Revoke
                  </Button>
                }
                title="Revoke token"
                description={`Anything that uses "${token.name}" stops working at once. You can't undo this.`}
                confirmLabel="Revoke"
                onConfirm={async () => {
                  await axios.delete(`/api/tokens/${token.id}`);
                  router.refresh();
                }}
              />
            )}
          </Flex>
        </li>
      ))}
    </ul>
  );
};

export default TokenList;
