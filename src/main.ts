import { createClient } from "@std/supabase";
import { Subscription } from "./types.t.ts";

import * as webpush from "@std/webpush";
import messages from "./messeges.ts";
import config from "./config.ts";

/// supabase service
const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_KEY")!,
);

const SUBSCRIPTION_TABLE_NAME = "subscriptions";
const CRASH_LOGS_TABLE_NAME = "crash_logs";

async function getEnabledSubs(): Promise<Subscription[]> {
  console.log("[getEnabledSubs] start");

  const subs = await supabase
    .from(SUBSCRIPTION_TABLE_NAME)
    .select()
    .eq("enabled", true);

  if (subs.error) {
    console.error("[getEnabledSubs] failed since:", subs.error);
    throw new Error("crash");
  }

  console.log("[getEnabledSubs] succeeded");
  return subs.data;
}

async function getNotificationStatus(
  uuid: string,
): Promise<{ enabled: boolean } | null> {
  console.log("[getNotificationStatus] start by:", uuid);

  const result = await supabase
    .from(SUBSCRIPTION_TABLE_NAME)
    .select("enabled")
    .eq("id", uuid)
    .limit(1)
    .maybeSingle();

  if (result.error) {
    console.error("[getNotificationStatus] failed since:", result.error);
    throw new Error("crash");
  }

  console.log("[getNotificationStatus] succeeded");
  return result.data ? { enabled: result.data.enabled } : null;
}

async function upsertSub(payload: Subscription) {
  console.log("[upsertSub] start");

  const res = await supabase
    .from(SUBSCRIPTION_TABLE_NAME)
    .upsert(payload, { onConflict: "id" });

  if (res.error) {
    console.error("[upsertSub] failed since:", res.error);
  }

  console.log("[upsertSub] succeeded, payload:", payload);
}

type CrashPayload = {
  uuid: string;
  error: Record<string, unknown>;
};
async function writeCrashLog(payload: CrashPayload) {
  console.log("[writeCrashLog] start");

  const res = await supabase
    .from(CRASH_LOGS_TABLE_NAME)
    .insert({ id: payload.uuid, error: payload });

  if (res.error) {
    console.error("[writeCrashLog] failed since:", res.error);
  }

  console.log("[writeCrashLog] succeeded, payload:", payload);
}

// Initilaize an webpush server
const vapidKeys = await webpush.importVapidKeys(
  JSON.parse(Deno.env.get("VAPID_KEYS")!),
);
const webpushServer = await webpush.ApplicationServer.new({
  contactInformation: Deno.env.get("VAPID_SUBJECT")!,
  vapidKeys,
});

const exportedPublicKey = await webpush.exportApplicationServerKey(vapidKeys);

/// notifcations service
async function snedNotification(sub: Subscription) {
  console.log("[snedNotification] attempting to send to:", sub.id);

  try {
    // parse db string to json object
    const pushSubscription = JSON.parse(String(sub.push_subscription));

    // Send a push notification to a stored PushSubscription
    const subscriber = webpushServer.subscribe(pushSubscription);

    const dailyMessageIndex = new Date().getDate() % messages.length;
    const dailyMessage = messages[dailyMessageIndex];

    if (!dailyMessage) {
      throw new Error("Daily message is undefined, throwing...");
    }

    await subscriber.pushTextMessage(dailyMessage, {
      topic: config.push.internal_title,
      ttl: config.push.ttl,
    });
  } catch (error: unknown) {
    if (error?.response?.status === 410 || error?.response?.status === 404) {
      console.log(
        "[snedNotification] Subscription expired (410), removing from DB...",
      );
      // todo: unction for deleting a row by push_subscription endpoint - to avoid dead-browsers get push again and again
      // await removeSubscriptionFromDb(subscription.endpoint);
      return;
    }

    console.error("[snedNotification] failed since:", error);
    throw new Error("[snedNotification] failed");
  }

  console.log("[snedNotification] finish");
}

export async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const { pathname } = url;
  const { method } = req;
  const { searchParams } = url;

  if (pathname === "/subscription/status") {
    const uuid = searchParams.get("uuid");
    if (!uuid) {
      return Response.json({ error: "missing uuid" }, { status: 400 });
    }

    try {
      const status = await getNotificationStatus(uuid);
      return Response.json(status ?? { enabled: false });
    } catch (err) {
      console.error("[/subscription/status] DB error:", err);
      return Response.json({ error: "failed to fetch status" }, {
        status: 500,
      });
    }
  }

  // retrive vapid_public_key for registration
  if (method === "GET" && pathname === "/pk") {
    return Response.json({ publicKey: exportedPublicKey });
  }

  if (method === "POST" && pathname === "/save") {
    try {
      const body: Subscription = await req.json();
      console.log("send to db:", body);

      await upsertSub(body);
      return Response.json({ ok: true });
    } catch (err) {
      console.error("Invalid JSON or DB error:", err);
      return Response.json({ error: "Failed to save sub" }, { status: 400 });
    }
  }

  // Serve the web files with the correct MIME type
  if (pathname === "/index.js") {
    const script = await Deno.readFile("./src/index.js");
    return new Response(script, {
      headers: { "content-type": "application/javascript; charset=utf-8" },
    });
  }

  if (pathname === "/global-exception-handler.js") {
    const script = await Deno.readFile("./src/global-exception-handler.js");
    return new Response(script, {
      headers: { "content-type": "application/javascript; charset=utf-8" },
    });
  }

  if (pathname === "/style.css") {
    const stylesheet = await Deno.readFile("./src/style.css");
    return new Response(stylesheet, {
      headers: {
        "content-type": "text/css",
      },
    });
  }

  if (pathname === "/sw.js") {
    const sw = await Deno.readFile("./src/sw.js");
    return new Response(sw, {
      headers: { "content-type": "application/javascript; charset=utf-8" },
    });
  }

  if (pathname === "/manifest.webmanifest") {
    const manifest = await Deno.readFile("./src/manifest.webmanifest");
    return new Response(manifest, {
      headers: { "content-type": "application/manifest+json; charset=utf-8" },
    });
  }

  if (pathname === "/favicon.svg") {
    const favicon = await Deno.readFile("./src/icons/favicon.svg");
    return new Response(favicon, {
      headers: { "content-type": "image/svg+xml" },
    });
  }

  if (pathname.startsWith("/icons/")) {
    const filename = pathname.slice("/icons/".length);
    // Guard against path traversal
    if (filename.includes("/") || filename.includes("..")) {
      return new Response(null, { status: 404 });
    }
    try {
      const icon = await Deno.readFile(`./src/icons/${filename}`);
      const ext = filename.split(".").pop();
      const mime = ext === "svg" ? "image/svg+xml" : "image/png";
      return new Response(icon, { headers: { "content-type": mime } });
    } catch {
      return new Response(null, { status: 404 });
    }
  }

  // send daily notif
  if (method === "POST" && pathname === "/send") {
    try {
      /// security logic
      console.info(
        "Daily send attempt, checking auth",
        new Date().toISOString(),
      );

      const expectedSecret = Deno.env.get("PUSH_TRIGGER_SECRET");
      const providedSecret = req.headers.get("x-push-secret");

      if (!expectedSecret || providedSecret !== expectedSecret) {
        console.warn("Invalid send initiated, BLOCKING");
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }

      console.info("Auth passed, sending push notifications...");

      /// send logic
      console.log("Begin sending push to all subs", new Date());

      //retrive all enable subs
      const enabledSubs = await getEnabledSubs();

      // send for each loop
      await Promise.all(
        enabledSubs.map((s) =>
          s.push_subscription
            // ? snedNotification(String(s.push_subscription))
            ? snedNotification(s)
            : Promise.resolve()
        ),
      );

      console.log(
        `Successfully sent [${enabledSubs.length}] push notifications`,
      );
      return Response.json({ ok: true });
    } catch (err) {
      console.error("Failed to send notifications to subs:", err);
      return Response.json({ error: "Failed to send notifications to subs" }, {
        status: 500,
      });
    }
  }

  if (method === "POST" && pathname === "/logcrash") {
    try {
      console.log("Begin logging crash", new Date());

      const body = await req.json();

      console.log("Received crash:", body);

      //Save to Supabase
      await writeCrashLog(body);

      console.log("Successfully logged crash");

      return Response.json({ ok: true });
    } catch (err) {
      console.warn("Couldn't log crash:", err);

      return Response.json(
        { ok: false },
        { status: 400 },
      );
    }
  }

  const html = await Deno.readFile("./src/index.html");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

if (import.meta.main) {
  Deno.serve(handler);
}
