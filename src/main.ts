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
// async function snedNotification(sub: Subscription) {
//   console.log("[snedNotification] attempting to send to:", sub.id);
//   const startedAt = performance.now();

//   try {
//     // parse db string to json object
//     const pushSubscription = JSON.parse(String(sub.push_subscription));

//     // Send a push notification to a stored PushSubscription
//     const subscriber = webpushServer.subscribe(pushSubscription);

//     const dailyMessageIndex = new Date().getDate() % messages.length;
//     const dailyMessage = messages[dailyMessageIndex];

//     if (!dailyMessage) {
//       throw new Error("Daily message is undefined, throwing...");
//     }

//     await subscriber.pushTextMessage(dailyMessage, {
//       topic: config.push.internal_title,
//       ttl: config.push.ttl,
//     });
//   } catch (error: unknown) {
//     const response = (error as {
//       response?: Response;
//     })?.response;

//     let responseBody: unknown = null;

//     if (response) {
//       try {
//         const rawBody = await response.clone().text();

//         try {
//           responseBody = JSON.parse(rawBody);
//         } catch {
//           responseBody = rawBody;
//         }
//       } catch (error: unknown) {
//         const response = (
//           error as { response?: Response }
//         )?.response;

//         let body: unknown = null;

//         if (response) {
//           const rawBody = await response.clone().text();

//           try {
//             body = JSON.parse(rawBody);
//           } catch {
//             body = rawBody;
//           }
//         }

//         const status = response?.status;

//         const reason =
//           typeof body === "object" && body !== null
//             ? (body as Record<string, unknown>).reason
//             : undefined;

//         const failureType =
//           status === 404 || status === 410
//             ? "subscription_expired"
//             : status === 429 || (status !== undefined && status >= 500)
//               ? "temporary_failure"
//               : status !== undefined
//                 ? "push_rejected"
//                 : "local_error";

//         console.error("[push] failed", {
//           subscriptionId: sub.id,
//           status,
//           reason,
//           failureType,
//           apnsId: response?.headers.get("apns-id"),
//           endpointOrigin: (() => {
//             try {
//               return new URL(
//                 JSON.parse(String(sub.push_subscription)).endpoint
//               ).origin;
//             } catch {
//               return "invalid_endpoint";
//             }
//           })(),
//           body,
//           errorName: error instanceof Error ? error.name : "Unknown",
//           errorMessage: error instanceof Error
//             ? error.message
//             : String(error),
//           durationMs: Math.round(performance.now() - startedAt),
//         });

//         throw error;
//       }
//     }
//   }
// }

async function snedNotification(sub: Subscription) {
  const startedAt = performance.now();

  let endpointOrigin = "unknown";

  try {
    if (!sub.push_subscription) {
      throw new Error("Missing push_subscription");
    }

    const pushSubscription = typeof sub.push_subscription === "string"
      ? JSON.parse(sub.push_subscription)
      : sub.push_subscription;

    endpointOrigin = new URL(pushSubscription.endpoint).origin;

    const subscriber = webpushServer.subscribe(pushSubscription);

    const dailyMessageIndex = new Date().getDate() % messages.length;

    const dailyMessage = messages[dailyMessageIndex];

    /* TEST MESSAGE */
    // const dailyMessage = "התינשאי לי, יובלי❤️?";

    if (!dailyMessage) {
      throw new Error("Daily message is undefined");
    }

    const topic = config.push.internal_title;

    console.log("[push] topic diagnostics", {
      topic,
      length: topic.length,
      valid: /^[a-zA-Z0-9_-]{1,32}$/.test(topic),
      charCodes: [...topic].map((c) => c.charCodeAt(0)),
    });

    await subscriber.pushTextMessage(dailyMessage, {
      // topic: config.push.internal_title,
      // topic: "abc123",
      ttl: config.push.ttl,
    });

    const durationMs = Math.round(performance.now() - startedAt);

    console.info("[push] accepted", {
      subscriptionId: sub.id,
      endpointOrigin,
      durationMs,
    });

    return { success: true as const };
  } catch (error: unknown) {
    const pushError = error as {
      response?: Response;
      isGone?: () => boolean;
    };

    const response = pushError.response;

    let responseBody: unknown = null;

    if (response) {
      try {
        const raw = await response.clone().text();

        try {
          responseBody = JSON.parse(raw);
        } catch {
          responseBody = raw;
        }
      } catch {
        responseBody = "Could not read response body";
      }
    }

    const reason = typeof responseBody === "object" && responseBody !== null
      ? (responseBody as Record<string, unknown>).reason
      : undefined;

    const gone = pushError.isGone?.() ?? false;

    console.error("[push] rejected", {
      subscriptionId: sub.id,
      endpointOrigin,
      status: response?.status ?? null,
      reason: reason ?? null,
      apnsId: response?.headers.get("apns-id") ?? null,
      gone,
      durationMs: Math.round(performance.now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
    });

    if (gone) {
      console.warn("[push] subscription is gone", {
        subscriptionId: sub.id,
      });

      // TODO: disable/remove this subscription in Supabase.
    }

    throw error;
  }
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
      await Promise.allSettled(
        enabledSubs.map((s) =>
          s.push_subscription ? snedNotification(s) : Promise.resolve()
        ),
      );

      /* TEST PUSH */
      // const testUserId = "0c1a1937-47bf-4a2c-a681-193924483c2a"
      // const testUser = enabledSubs.find(s => s.id === testUserId)
      // await snedNotification(testUser!);

      console.log(
        `Successfully sent [${enabledSubs.length}] push notifications`,
      );
      return Response.json({ ok: true });
    } catch (error: unknown) {
      console.error("[snedNotification] failed");

      if (error instanceof Error) {
        console.error("Error name:", error.name);
        console.error("Error message:", error.message);
        console.error("Error stack:", error.stack);
      }

      const response = (
        error as { response?: Response }
      )?.response;

      if (response) {
        console.error("========== PUSH RESPONSE ==========");
        console.error("Status:", response.status);
        console.error("Status text:", response.statusText);
        console.error("URL:", new URL(response.url).origin);
        console.error(
          "Headers:",
          Object.fromEntries(response.headers.entries()),
        );

        try {
          const body = await response.clone().text();
          console.error("Response body:", JSON.stringify(body));
        } catch (readError) {
          console.error("Failed reading response body:", readError);
        }

        console.error("===================================");
      }

      throw error;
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
