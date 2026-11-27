import { PushNotifications } from "@capacitor/push-notifications";
import { executePanicWipe } from "./wipe";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://bystander-o8pr.onrender.com";

export async function registerPushNotifications(token: string): Promise<void> {
  const permission = await PushNotifications.requestPermissions();
  if (permission.receive !== "granted") return;

  await PushNotifications.register();

  PushNotifications.addListener("registration", async (pushToken) => {
    await fetch(`${API_URL}/auth/push-subscription`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ subscription: pushToken.value }),
    });
  });

  PushNotifications.addListener("pushNotificationReceived", async (notification) => {
    const data = notification.data;

    if (data?.type === "wipe") {
      await executePanicWipe();
    }
  });
}
