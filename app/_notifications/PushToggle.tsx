"use client";

import { DropdownMenu, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { BellOff, BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { PUSH_SW_PATH, urlBase64ToUint8Array } from "@/lib/pushConstants";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type State =
  | "loading"
  | "unsupported"
  | "denied"
  | "demo"
  | "enabled"
  | "disabled";

const canUsePush = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

const PushToggle = () => {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!VAPID_PUBLIC_KEY) return;
    let active = true;

    const load = async () => {
      if (!canUsePush()) {
        if (active) setState("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (active) setState("denied");
        return;
      }
      try {
        const [{ data }, registration] = await Promise.all([
          axios.get<{ demoBlocked: boolean }>("/api/push/subscribe"),
          navigator.serviceWorker.getRegistration(PUSH_SW_PATH),
        ]);
        if (!active) return;
        if (data.demoBlocked) {
          setState("demo");
          return;
        }
        const subscription = await registration?.pushManager.getSubscription();
        if (active) setState(subscription ? "enabled" : "disabled");
      } catch {
        if (active) setState("disabled");
      }
    };

    load();
    return () => {
      active = false;
    };
  }, []);

  if (!VAPID_PUBLIC_KEY || state === "loading") return null;

  const enable = async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        setState("denied");
        return;
      }
      if (permission !== "granted") return;

      const registration = await navigator.serviceWorker.register(PUSH_SW_PATH);
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        }));
      await axios.post("/api/push/subscribe", subscription.toJSON());
      setState("enabled");
      toast.success("Browser notifications enabled");
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const registration =
        await navigator.serviceWorker.getRegistration(PUSH_SW_PATH);
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await axios.delete("/api/push/subscribe", {
          data: { endpoint: subscription.endpoint },
        });
        await subscription.unsubscribe();
      }
      setState("disabled");
      toast.success("Browser notifications turned off");
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (state === "demo") {
    return (
      <Text as="div" size="1" color="gray" className="px-3 py-1">
        Browser push is off in the demo
      </Text>
    );
  }
  if (state === "unsupported") {
    return (
      <Text as="div" size="1" color="gray" className="px-3 py-1">
        Browser push is not supported here
      </Text>
    );
  }
  if (state === "denied") {
    return (
      <Text as="div" size="1" color="gray" className="px-3 py-1">
        Browser push blocked in settings
      </Text>
    );
  }

  const isEnabled = state === "enabled";
  return (
    <DropdownMenu.Item
      disabled={busy}
      onSelect={(event) => {
        event.preventDefault();
        if (isEnabled) disable();
        else enable();
      }}
    >
      <Flex align="center" gap="2">
        {isEnabled ? <BellOff size={14} /> : <BellRing size={14} />}
        <span>{isEnabled ? "Disable browser push" : "Enable browser push"}</span>
      </Flex>
    </DropdownMenu.Item>
  );
};

export default PushToggle;
