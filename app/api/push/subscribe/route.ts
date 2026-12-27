import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import {
  pushSubscribeSchema,
  pushUnsubscribeSchema,
} from "@/app/validationSchema";
import { AccessError, apiRoute, requireUser } from "@/lib/access";
import { isDemoUser } from "@/lib/demo";
import { isPushEnabled } from "@/lib/push";
import {
  isSafePushEndpoint,
  PUSH_MAX_SUBSCRIPTIONS_PER_USER,
} from "@/lib/pushConstants";
import prisma from "@/prisma/client";

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export const GET = apiRoute(async (req) => {
  const user = await requireUser();
  const endpoint = req.nextUrl.searchParams.get("endpoint");
  const count =
    endpoint !== null
      ? isSafePushEndpoint(endpoint)
        ? await prisma.pushSubscription.count({
            where: { userId: user.id, endpoint },
          })
        : 0
      : await prisma.pushSubscription.count({
          where: { userId: user.id },
        });
  return NextResponse.json({
    enabled: isPushEnabled(),
    subscribed: count > 0,
    demoBlocked: isDemoUser(user),
  });
});

export const POST = apiRoute(async (req) => {
  const user = await requireUser();
  if (isDemoUser(user)) {
    throw new AccessError(403, "Push notifications are turned off in the demo.");
  }
  if (!isPushEnabled()) {
    throw new AccessError(404, "Push notifications are not configured.");
  }

  const { endpoint, keys } = pushSubscribeSchema.parse(await req.json());

  try {
    await prisma.$transaction(async (tx) => {
      // Serialize subscription cap checks for this user.
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${user.id} FOR UPDATE`;

      const existing = await tx.pushSubscription.findUnique({
        where: { endpoint },
        select: { id: true, userId: true, p256dh: true, auth: true },
      });

      if (existing?.userId === user.id) {
        await tx.pushSubscription.update({
          where: { id: existing.id },
          data: { p256dh: keys.p256dh, auth: keys.auth },
        });
        return;
      }

      if (existing) {
        // Require matching browser subscription keys so knowing an endpoint URL
        // alone cannot hijack or disable another user's push subscription.
        if (
          !sameSecret(existing.p256dh, keys.p256dh) ||
          !sameSecret(existing.auth, keys.auth)
        ) {
          throw new AccessError(409, "Push endpoint is already registered.");
        }
      }

      const count = await tx.pushSubscription.count({
        where: { userId: user.id },
      });
      if (count >= PUSH_MAX_SUBSCRIPTIONS_PER_USER) {
        // A browser whose session expired can't remove its own row, so old rows
        // make room instead of locking the user out.
        const oldest = await tx.pushSubscription.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "asc" },
          take: count - PUSH_MAX_SUBSCRIPTIONS_PER_USER + 1,
          select: { id: true },
        });
        await tx.pushSubscription.deleteMany({
          where: { id: { in: oldest.map((row) => row.id) } },
        });
      }

      if (existing) {
        await tx.pushSubscription.update({
          where: { id: existing.id },
          data: {
            userId: user.id,
            p256dh: keys.p256dh,
            auth: keys.auth,
            createdAt: new Date(),
          },
        });
        return;
      }

      await tx.pushSubscription.create({
        data: {
          userId: user.id,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
        },
      });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AccessError(409, "Push endpoint is already registered.");
    }
    throw error;
  }

  return NextResponse.json({ subscribed: true }, { status: 201 });
});

export const DELETE = apiRoute(async (req) => {
  const user = await requireUser();
  const { endpoint } = pushUnsubscribeSchema.parse(await req.json());
  await prisma.pushSubscription.deleteMany({
    where: { endpoint, userId: user.id },
  });
  return NextResponse.json({ subscribed: false });
});
