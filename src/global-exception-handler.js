const LOG_ENDPOINT = "/logcrash";
const APP_VERSION = "1.0.0";
const UUID = localStorage.getItem("user_uuid") ?? null;

function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isRunningAsInstalledApp() {
  return (
    globalThis.matchMedia("(display-mode: standalone)").matches ||
    globalThis.navigator.standalone === true
  );
}

// Convert arbitrary thrown values into a consistent structure.
function normalizeError(error) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack ?? null,
    };
  }

  return {
    name: "UnknownError",
    message: String(error),
    stack: null,
  };
}

function collectDiagnostics() {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    language: navigator.language,
    online: navigator.onLine,

    ios: isIOS(),
    standalone: isRunningAsInstalledApp(),

    serviceWorker: "serviceWorker" in navigator,
    pushManager: "PushManager" in globalThis,

    notification: "Notification" in globalThis,

    notificationPermission: "Notification" in globalThis
      ? Notification.permission
      : "unsupported",

    secureContext: globalThis.isSecureContext,
    visibilityState: document.visibilityState,
  };
}

export function reportError(error, metadata = {}) {
  const normalized = normalizeError(error);

  const payload = {
    uuid: UUID,
    schemaVersion: 1,
    eventType: metadata.eventType ?? "client_error",

    occurredAt: new Date().toISOString(),
    appVersion: APP_VERSION,

    message: normalized.message,
    name: normalized.name,
    stack: normalized.stack,

    context: {
      ...collectDiagnostics(),
      url: location.pathname,
      ...metadata,
    },
  };

  // Always log locally, even if reporting fails.
  console.error("[ErrorMonitor]", payload);

  /// SEND MONITOR TO DB
  try {
    const body = new Blob(
      [JSON.stringify(payload)],
      { type: "application/json" },
    );

    // Prefer sendBeacon for background/unload scenarios.
    if (navigator.sendBeacon?.(LOG_ENDPOINT, body)) {
      return;
    }

    // Fallback.
    fetch(LOG_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Never recursively report reporting failures.
    });
  } catch (reportingError) {
    console.warn(
      "[ErrorMonitor] Reporting failed",
      reportingError,
    );
  }
}

// 1. Uncaught synchronous errors
globalThis.addEventListener("error", (event) => {
  reportError(
    event.error ?? event.message,
    {
      eventType: "uncaught_error",
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
    },
  );
});

// 2. Unhandled Promise rejections
globalThis.addEventListener("unhandledrejection", (event) => {
  reportError(event.reason, {
    eventType: "unhandled_rejection",
  });
});
