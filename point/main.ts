import { createClient } from "@std/supabase";
import { Sub } from "./types.t.ts";
import data from "./messeges.json" with { type: "json" };


// const html = `
// <!DOCTYPE html>
// <html lang="he">

// <head>
//     <meta charset="UTF-8">
//     <meta name="viewport" content="width=device-width, initial-scale=1.0">
//     <title>נקודה טובה</title>
//     <style>
//         p {
//             margin-block-start: 0.5em;
//             margin-block-end: 0.5em;
//         }

//         fieldset {
//             border-radius: 8px;
//             max-width: 600px;
//         }

//         summary {
//             font-weight: bold;
//         }
//     </style>
// </head>

// <body dir="rtl" style="height: 100%; width: 100%; margin: 0; padding: 0;">
//     <div
//         style="padding: 10px 15px 0 15px; height: 90svh; display: flex; flex-direction: column; align-items: start; gap: 24px;">
//         <form action="/" method="post">
//             <fieldset>
//                 <legend>האם ברצונך לקבל התראה יומית?</legend>
//                 <div style="display: flex; flex-direction: column; gap: 40px">
//                     <div>
//                         <label><input type="radio" name="isActive" value="yes" /> כן</label>
//                         <label><input type="radio" name="isActive" value="no" /> לא</label>
//                     </div>
//                     <div style="display: flex; align-items: center; justify-content: end;">
//                         <button type="submit" style="max-width: 50px; border-radius: 6px; hover: background-color: blue">
//                             שמור
//                         </button>
//                     </div>
//                 </div>
//             </fieldset>
//         </form>

//         <div style="display: flex; flex-direction: column; align-items: start; gap: 10px;">
//             <details>
//                 <summary>מטרת האפליקציה</summary>
//                 <div style="padding: 10px, 8px, 0, 0;">
//                     <p>פעם ביום, מגיעה מחשבה קטנה אחת. משהו שכבר ידעת, ואולי קצת שכחת.</p>
//                     <p>להתקשר למישהו שאוהבים, לעצור לנשימה, ללכת לים, או פשוט לשים לב לרגע.</p>


//                 </div>
//             </details>
//             <details>
//                 <summary>פרטיות</summary>
//                 <div style="padding: 10px, 8px, 0, 0;">
//                     <p>ההתראות מגיעות ללא צורך בחשבון, מימלא אנו לא שומרים שום מידע אישי על המשתמש, מלבד דברים הנצרכים
//                         טכנית, שהם:</p>
//                     <p>מזהה אנונימי, כתובת ההתראות של המכשיר</p>
//                     <p>כיבוי ההתראות מוחק את כתובת ההתראות.</p>
//                 </div>
//             </details>
//         </div>
//     </div>
// </body>

// </html> 
// `

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const SUBS_TABLE_NAME = 'subs'

async function getSubs(): Promise<Sub[]> {
  console.log("[getSubs] start");

  const subs = await supabase
    .from(SUBS_TABLE_NAME)
    .select();

  if (subs.error) {
    console.error("[getSubs] failed since:", subs.error);
    throw new Error("crash");
  }

  console.log("[getSubs] succeeded");
  return subs.data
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
  return subs.data
}

async function upsertSub(payload: Sub) {
  console.log("[upsertSub] start");

  const res = await supabase
    .from(SUBS_TABLE_NAME)
    .upsert(payload, { onConflict: 'id' });

  if (res.error) {
    console.error("[upsertSub] failed since:", res.error);
  }

  console.log("[upsertSub] succeeded, payload:", payload);
}

export async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const { pathname } = url
  const { method } = req;
  const { searchParams } = url;

  if (pathname === "/getSubs/") {
    const uuid = searchParams.get("uuid");
    if (!uuid) {
      return Response.json({ error: "invalid guid" }, { status: 400 });
    }

    const subData = await getSubByUuid(uuid)
    return Response.json(subData);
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

  // Serve the service worker with the correct JavaScript MIME type
  if (pathname === "/service-worker.js") {
    const sw = await Deno.readFile("./service-worker.js");
    console.log("sw", sw)
    return new Response(sw, {
      headers: { "content-type": "application/javascript; charset=utf-8" },
    });
  }


  const html = await Deno.readFile("./a.html");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

if (import.meta.main) {
  Deno.serve(handler);
}
