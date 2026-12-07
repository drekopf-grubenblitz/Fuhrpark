"use strict";

(() => {
  const install = $("installFleetApp");
  let prompt;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/app-sw.js").catch(() => {});
  window.addEventListener("beforeinstallprompt",event => {
    event.preventDefault();
    prompt = event;
    install.hidden = false;
  });
  install.addEventListener("click",async () => {
    if (!prompt) return;
    const event = prompt;
    prompt = null;
    install.hidden = true;
    try { await event.prompt(); } catch { notify("Nutze zum Installieren das Menü deines Browsers."); }
  });
  window.addEventListener("appinstalled",() => { install.hidden = true; prompt = null; });
})();
