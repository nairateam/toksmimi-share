"use client";

import { useEffect } from "react";

/** Installs the service worker that receives photos shared from WhatsApp (public/sw.js). */
export function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
  }, []);
  return null;
}
