/// UTILS
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding)
    .replace(/\-/g, "+")
    .replace(/_/g, "/");

  const rawData = globalThis.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
///

/// FETCHING
async function getSubData(uuid) {
  const url = `/getSubs/?uuid=${uuid}`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Response status: ${response.status}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error(error.message);
    return null;
  }
}

async function postSubData(payload) {
  try {
    const response = await fetch("/saveSub", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`Response status: ${response.status}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error(error.message);
  }
}
///

// local-storage UUID variable
function getOrCreateUserUUID() {
  let uuid = localStorage.getItem("user_uuid");
  if (!uuid) {
    uuid = crypto.randomUUID(); // מייצר UUID תקני מובנה בדפדפן
    localStorage.setItem("user_uuid", uuid);
  }
  return uuid;
}

function isClientPushable() {
  console.log("[isClientPushable] begin...");

  if (!("serviceWorker" in navigator)) {
    // Service Worker isn't supported on this browser, disable or hide UI.
    console.error("serviceWorker: FAILED!");
    return false;
  }
  console.log("serviceWorker: Pass!");

  if (!("PushManager" in window)) {
    // Push isn't supported on this browser, disable or hide UI.
    console.error("PushManager: FAILED!");
    return false;
  }
  console.log("PushManager: Pass!");

  console.log("[isClientPushable] finish");
  return true;
}

function registerServiceWorker() {
  return navigator.serviceWorker
    .register("sw.js", {
      scope: "./",
    })
    .then(function (registration) {
      console.log("Service worker successfully registered.");
      return registration;
    })
    .catch(function (err) {
      console.error("Unable to register service worker.", err);
    });
}

function askPermission() {
  return new Promise(function (resolve, reject) {
    const permissionResult = Notification.requestPermission(function (result) {
      resolve(result);
    });

    if (permissionResult) {
      permissionResult.then(resolve, reject);
    }
  }).then(function (permissionResult) {
    if (permissionResult !== "granted") {
      throw new Error("We weren't granted permission.");
    }

    console.log("client grant permission access");
  });
}

function subscribeUserToPush() {
  return navigator.serviceWorker
    .register("/sw.js")
    .then(async function (registration) {
      const response = await fetch("/vapidPublicKey");
      const { publicKey } = await response.json();

      const subscribeOptions = {
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      };

      return registration.pushManager.subscribe(subscribeOptions);
    })
    .then(function (rawPushSubscription) {
      const pushSubscription = JSON.stringify(rawPushSubscription);
      console.log("Received PushSubscription: ", pushSubscription);
      return pushSubscription;
    });
}

/// run
const uuid = getOrCreateUserUUID();
const subData = await getSubData(uuid);

// update checkbox state by db recent data
const checkboxElem = document.getElementById("enabled");
if (checkboxElem && subData) {
  checkboxElem.checked = Boolean(subData.enabled);
}

// short-circuit
if (!isClientPushable()) {
  alert("הדפדפן הנוכחי אינו תומך בהתראות, יש להיכנס דרך דפדפן אחר.");
  throw new Error("This browser isn't supporting WebPush.");
}

await registerServiceWorker();

askPermission();

const pushSubscription = await subscribeUserToPush();

// displaying form and enabling "save" button
const loader = document.getElementById("loader");
const form = document.getElementById("form");
const formSubmitBtn = document.getElementById("form-submit-btn");
if (form && loader) {
  loader.style.display = "none";
  form.style.display = "block";
}
if (formSubmitBtn) {
  formSubmitBtn.disabled = false;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const formData = new FormData(form);

  const enabled = formData.get("enabled") === "on";

  const payload = {
    id: uuid,
    push_subscription: enabled ? pushSubscription : null,
    enabled,
    message_index: subData
      ? subData.message_index + 1
      : Math.floor(Math.random() * 10),
  };

  const postSubRes = await postSubData(payload);

  // update the user on success
  alert(
    postSubRes.ok ? "השמירה בוצעה בהצלחה" : "אירעה שגיאה, אנא נסו מאוחר יותר",
  );
});
