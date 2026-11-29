import { createClient } from "@std/supabase";
import { Sub } from "./types.t.ts";

import * as webpush from "@std/webpush";
import messages from "./messeges.ts";
import config from "./config.ts";

/// supabase service
const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_KEY")!,
);

const SUBS_TABLE_NAME = "subs";

async function getEnabledSubs(): Promise<Sub[]> {
  console.log("[getEnabledSubs] start");

  const subs = await supabase
    .from(SUBS_TABLE_NAME)
    .select()
    .eq("enabled", true);

  if (subs.error) {
    console.error("[getEnabledSubs] failed since:", subs.error);
    throw new Error("crash");
  }

  console.log("[getEnabledSubs] succeeded");
  return subs.data;
}

async function getSubByUuid(uuid: string): Promise<Sub> {
  console.log("[getSubByUuid] start by:", uuid);

  const subs = await supabase
    .from(SUBS_TABLE_NAME)
    .select()
    .eq("id", uuid)
    .limit(1)
    .maybeSingle();

  if (subs.error) {
    console.error("[getSubByUuid] failed since:", subs.error);
    throw new Error("crash");
  }

  console.log("[getSubByUuid] succeeded");
  return subs.data;
}

async function upsertSub(payload: Sub) {
  console.log("[upsertSub] start");

  const res = await supabase
    .from(SUBS_TABLE_NAME)
    .upsert(payload, { onConflict: "id" });

  if (res.error) {
    console.error("[upsertSub] failed since:", res.error);
  }

  console.log("[upsertSub] succeeded, payload:", payload);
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
async function snedNotification(sub: Sub) {
  console.log("[snedNotification] attempting to send to:", sub.id);

  try {
    // parse db string to json object
    const pushSubscription = JSON.parse(String(sub.push_subscription));

    // Send a push notification to a stored PushSubscription
    const subscriber = webpushServer.subscribe(pushSubscription);
    const dailyMessage = messages.find((x) =>
      x.id == (new Date().getDay() % messages.length)
    )?.content;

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

  if (pathname === "/getSubs/") {
    const uuid = searchParams.get("uuid");
    if (!uuid) {
      return Response.json({ error: "invalid guid" }, { status: 400 });
    }

    const subData = await getSubByUuid(uuid);
    return Response.json(subData);
  }

  // retrive vapid_public_key for registration
  if (method === "GET" && pathname === "/vapidPublicKey") {
    return Response.json({ publicKey: exportedPublicKey });
  }

  if (method === "POST" && pathname === "/saveSub") {
    try {
      const body: Sub = await req.json();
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

  // send daily notif
  if (method === "POST" && pathname === "/send") {
    try {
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
        status: 400,
      });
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
