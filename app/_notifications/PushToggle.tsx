"use client";

import { DropdownMenu, Flex, Text } from "@radix-ui/themes";
import axios from "axios";
import { BellOff, BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { PUSH_SW_PATH, urlBase64ToUint8Array } from "@/lib/pushConstants";
import { getBrowserPushSubscription, isPushSupported } from "./pushClient";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type State =
  | "loading"
  | "unconfigured"
  | "unsupported"
  | "denied"
  | "demo"
  | "enabled"
  | "disabled";

const PushToggle = () => {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!VAPID_PUBLIC_KEY) return;
    let active = true;

    const load = async () => {
      if (!isPushSupported()) {
        if (active) setState("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (active) setState("denied");
        return;
      }
      try {
        const subscription = await getBrowserPushSubscription();
        const { data } = await axios.get<{
          enabled: boolean;
          subscribed: boolean;
          demoBlocked: boolean;
        }>("/api/push/subscribe", {
          params: subscription ? { endpoint: subscription.endpoint } : undefined,
        });
        if (!active) return;
        if (!data.enabled) {
          setState("unconfigured");
          return;
        }
        if (data.demoBlocked) {
          setState("demo");
          return;
        }
        if (subscription && !data.subscribed) {
          void subscription.unsubscribe().catch(() => {});
        }
        setState(subscription && data.subscribed ? "enabled" : "disabled");
      } catch {
        if (active) setState("disabled");
      }
    };

    load();
    return () => {
      active = false;
    };
  }, []);

  if (!VAPID_PUBLIC_KEY || state === "loading" || state === "unconfigured") {
    return null;
  }

  const enable = async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        setState("denied");
        return;
      }
      if (permission !== "granted") return;

      await navigator.serviceWorker.register(PUSH_SW_PATH);
      // Wait for an active worker before calling `pushManager.subscribe`.
      const registration = await navigator.serviceWorker.ready;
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
      const subscription = await getBrowserPushSubscription();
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
