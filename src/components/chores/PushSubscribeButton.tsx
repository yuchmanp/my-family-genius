"use client";

import { useState } from "react";
import { subscribeToPush } from "@/app/actions";

export default function PushSubscribeButton() {
  const [status, setStatus] = useState<"idle" | "subscribing" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubscribe() {
    setStatus("subscribing");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setErrorMsg("Notification permission denied");
        setStatus("error");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!;

      // Convert VAPID key to Uint8Array
      const padding = "=".repeat((4 - (vapidPublicKey.length % 4)) % 4);
      const base64 = (vapidPublicKey + padding).replace(/-/g, "+").replace(/_/g, "/");
      const raw = atob(base64);
      const array = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) array[i] = raw.charCodeAt(i);

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: array,
      });

      const json = subscription.toJSON();
      const fd = new FormData();
      // member_name is assigned server-side from the logged-in session.
      fd.set("endpoint", json.endpoint!);
      fd.set("p256dh", json.keys!.p256dh!);
      fd.set("auth", json.keys!.auth!);
      await subscribeToPush(fd);

      setStatus("done");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to subscribe");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <p className="text-sm text-sage font-medium">
        Notifications enabled!
      </p>
    );
  }

  if (status === "error") {
    return (
      <p className="text-sm text-rose font-medium">
        {errorMsg}
      </p>
    );
  }

  if (status === "subscribing") {
    return <p className="text-sm text-muted">Subscribing...</p>;
  }

  return (
    <button
      onClick={handleSubscribe}
      className="px-4 py-2 rounded-xl bg-lavender text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
    >
      Enable Notifications
    </button>
  );
}
