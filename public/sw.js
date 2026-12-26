/* Shows notifications. It keeps nothing and never touches page requests. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* shown with the plain text below */ }
  e.waitUntil(self.registration.showNotification(d.title || "hangnear", { body: d.body || "Something new is waiting for you.", tag: d.tag, icon: "/icon-192.png", badge: "/icon-192.png", data: { href: d.href } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const href = e.notification.data && e.notification.data.href;
  const url = new URL(typeof href === "string" && href.startsWith("/") && !href.startsWith("//") ? href : "/notices", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((all) => (all[0] ? all[0].focus().then((c) => c.navigate(url)) : self.clients.openWindow(url))));
});
