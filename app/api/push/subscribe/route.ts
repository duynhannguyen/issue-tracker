import { NextResponse } from "next/server";
import {
  pushSubscribeSchema,
  pushUnsubscribeSchema,
} from "@/app/validationSchema";
import { AccessError, apiRoute, requireUser } from "@/lib/access";
import { isDemoUser } from "@/lib/demo";
import { isPushEnabled } from "@/lib/push";
import { PUSH_MAX_SUBSCRIPTIONS_PER_USER } from "@/lib/pushConstants";
import prisma from "@/prisma/client";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  const count = await prisma.pushSubscription.count({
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

  await prisma.$transaction(async (tx) => {
    const existing = await tx.pushSubscription.findUnique({
      where: { endpoint },
      select: { id: true, userId: true },
    });
    if (existing) {
      // Reassign to the current user if someone switched accounts in this browser.
      await tx.pushSubscription.update({
        where: { id: existing.id },
        data: { userId: user.id, p256dh: keys.p256dh, auth: keys.auth },
      });
      return;
    }

    const count = await tx.pushSubscription.count({
      where: { userId: user.id },
    });
    if (count >= PUSH_MAX_SUBSCRIPTIONS_PER_USER) {
      throw new AccessError(400, "Too many push subscriptions on this account.");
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
