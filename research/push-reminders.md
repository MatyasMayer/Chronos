# What do reliable Web Push reminders need from the server? (December 2026)

Research for [What do reliable Web Push reminders need from the server?](https://github.com/MatyasMayer/Chronos/issues/56), which feeds [What reminders does Chronos send, and when?](https://github.com/MatyasMayer/Chronos/issues/21). Context: [ADR 0001](../docs/adr/0001-pwa-only-no-native-wrapper.md) (reminders on the iPhone are server-sent Web Push only), [ADR 0004](../docs/adr/0004-imports-keep-owner-edits.md) (Cancelled and soft-deleted items send none; imported items change under the Import), and the decisions in [What is in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10) (Cut 1 sends "Event starting" and "Task due" with fixed default timing) and [What do the CTU imports cover?](https://github.com/MatyasMayer/Chronos/issues/19) (sources poll every 3 hours). It builds on `research/pwa-capabilities`. Targets: iPhone 14 on iOS 27 as a Home Screen web app, and Windows installs in Brave and Edge. Terms follow `GLOSSARY.md`.

Every claim carries one of four labels:

- **Observed**: I ran it (scripts described in the appendix) or read the shipping source myself.
- **Documented**: a primary source says it (RFC, Apple, WebKit, Google, library docs).
- **Reported**: a forum thread, bug report or vendor blog says it. Treat as leads.
- **Judgement**: my inference or recommendation.

## TL;DR

- **One design works on both platforms:** a `reminder` table in the existing PostgreSQL, a poller in the NestJS process that claims due rows with `FOR UPDATE SKIP LOCKED`, and a standard declarative Web Push JSON payload that the service worker also understands (so Brave shows the same notification). No queue library is needed. pg-boss is a sound fallback; Graphile Worker is the weakest fit (4 hour crash lock).
- **Send just in time.** Web Push has no scheduled delivery, and a message already handed to a push service can only be replaced (by Topic), not withdrawn. So never send early. Fire at the due moment, so "cancel" is a database update.
- **Always set TTL yourself, to "how long is this still useful".** The `web-push` library defaults to 4 weeks (observed), which would deliver yesterday's "Lecture starts" next month. Apple rejects a TTL of 0 (documented), so the minimum is 1 second.
- **Use `Urgency: high`, a stable `Topic` per reminder, and a stable `tag`.** Apple documents `high` as "attempt to deliver immediately". Apple's APNs storage keeps one pending notification per app per device while the phone is offline (documented for APNs, unverified for web push), so several reminders queued behind an offline phone can collapse into one.
- **Declarative Web Push: yes, on the iPhone.** It exists since iOS 18.4, has no silent push penalty, and survives the service worker being removed. Brave does not implement it, so the same JSON is parsed by the service worker there.
- **No "Done" or "Snooze" buttons on the iPhone, now or in iOS 27.** WebKit builds every notification with an empty action list and does not parse `actions`. Brave on Windows can show them, but Cut 1 should not depend on them.
- **A 201 from the push service does not mean the notification appeared.** Apple can answer 201 for a dead endpoint (reported), and the phone silently drops pushes when permission is off or the icon is gone (observed in WebKit source). The app must report its own subscription at every launch, and the server must show per-Device health in Settings. This is the single most important reliability rule, and a WebKit engineer recommends it.
- **Focus and quiet hours: the web cannot set an interruption level.** Chronos cannot break through Focus or be "Time Sensitive". The only lever is when the server sends.

## 1. Delivery: TTL, Urgency, Topic, offline devices, replacing and withdrawing

### What the headers do

| Header | RFC 8030 (**documented**) | Apple push service (**documented**) | Google / FCM (**documented**) |
| --- | --- | --- | --- |
| `TTL` | Required, seconds. The service MUST NOT deliver after it elapses. It MAY keep the message shorter and says so in a `TTL` response header. TTL 0 means "deliver now if the device is reachable, else drop" ([5.2](https://www.rfc-editor.org/rfc/rfc8030#section-5.2)). The service is not obliged to count the time the app server spent sending. | Required and **must be a positive number** (error `BadTtl`: the header is missing or not a positive number). Stored for up to **30 days**, then removed. "The number of notifications the push services stores while the device is offline is limited" ([Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)). | Value 0 to 2,419,200 s (28 days); default 4 weeks if absent. TTL 0 discards anything not deliverable immediately ([FCM](https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan)). |
| `Urgency` | `very-low`, `low`, `normal` (default), `high`. Meant to let the device stay asleep for trivial messages; the RFC example for `high` is a "time-sensitive alert" ([5.3](https://www.rfc-editor.org/rfc/rfc8030#section-5.3)). | Same four values (else `BadUrgency`). "To attempt to deliver the notification immediately, specify `high`." | Not covered on the FCM pages I could fetch. I found no document that maps `Urgency` to a Chrome behaviour. |
| `Topic` | At most 32 characters of URL-safe Base64. A new message with the same Topic replaces the pending one (its TTL and Urgency too). Only messages still stored at the push service can be replaced. Not forwarded to the device ([5.4](https://www.rfc-editor.org/rfc/rfc8030#section-5.4)). | "Optional identifier that the push service uses to coalesce notifications." Max 32 characters. A bad value gives `BadWebPushTopic`. | FCM calls this the collapse key. FCM stores **at most four different collapsible messages per device** and, beyond that, keeps four with "no determining factor" ([FCM](https://firebase.google.com/docs/cloud-messaging/customize-messages/collapsible-message-types)). That page is about the FCM API; that Brave endpoints behave the same is **judgement**. |

**Judgement:** use `high` for both Cut 1 reminders. At a handful of pushes a day the battery argument for lower urgency does not apply, and the Apple wording is the only explicit promise either vendor makes about timeliness.

### What happens to a reminder sent while the device is offline

- **Documented (Apple, native APNs pages):** "If APNs can’t deliver a notification immediately, it may store the notification for 30 days or less" and "**APNs stores only one notification per bundle ID.** When you send multiple notifications to the same device for a bundle ID, APNs selects only one notification to store. In most cases, the latest notification is stored", and it may reorder ([Sending notification requests to APNs](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns), [Metrics](https://developer.apple.com/documentation/usernotifications/viewing-the-status-of-push-notifications-using-metrics-and-apns)). WebKit says Web Push on Apple platforms "uses the same Apple Push Notification service" ([Meet Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/)). **Unverified:** whether the one-per-app rule applies per web app, per subscription or per Topic. Device test 2 settles it.
- **Documented (Google):** stored until the TTL ends, up to 4 weeks, and at most four collapsible messages per device (above).
- **Judgement:** a phone that is offline for an hour will, at best, receive one of the reminders sent during that hour, and any reminder whose TTL ended meanwhile never arrives. So the reminder text must stand alone (absolute times, no "in 10 minutes"), and the app must show what the user missed when it opens (Today already shows overdue Tasks and the day schedule).

### Replacing and withdrawing an outdated reminder

There are four layers, and only the first is fully in the server's control:

1. **Before it is sent: cancel the row.** Nothing leaves the server. (**Judgement**; this is why the design sends just in time.)
2. **Sent but still stored at the push service: replace by Topic.** The replacement must itself be a visible notification (a silent "cancel" push is not allowed, see section 3), so withdrawal means sending a corrected reminder with the same Topic. The RFC gives the server no call to delete a stored message.
3. **Already shown on the device: replace by `tag`, or close it.** Both Chromium and WebKit support `getNotifications()` ([MDN browser-compat-data](https://github.com/mdn/browser-compat-data) 8.1.14: Safari iOS 16.4, Chrome 40) and `tag` is in the shipping WebKit option set (**observed** in [`NotificationOptions.idl`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/notifications/NotificationOptions.idl), main branch). On every app open the client can call `registration.getNotifications()` and `close()` the ones whose Task is now done or whose Event moved. **Unverified on the iPhone:** whether a second push with the same `tag` replaces the first or stacks (the daemon builds each notification request with a unique ID, **observed** in `WebPushDaemon.mm`). Device test 4.
4. **Do not rely on the device to suppress.** On iOS a push must always show something (section 3), so the service worker cannot choose to show nothing.

Because the server is online whenever a Task is ticked in Cut 1 ("Ticking a Task or adding an Event needs a connection until Cut 2", [#10](https://github.com/MatyasMayer/Chronos/issues/10)), the server always knows the current state when it sends. This changes in Cut 2 (offline edits): a Task ticked offline can still get its "Task due" push. Accept it; closing stale notifications on the next open covers most of it.

### Other limits worth encoding

- **Payload:** max 4096 bytes on the wire; RFC 8291 gives 3993 bytes of plaintext. Apple: `PayloadTooLarge` over 4 KB. **Observed:** a declarative reminder with a `data` block was 294 bytes plaintext, 397 bytes encrypted.
- **VAPID:** the JWT `exp` may not be more than 24 hours ahead ([RFC 8292](https://www.rfc-editor.org/rfc/rfc8292)); Apple: do not refresh the JWT more than once per hour, the public key must match the one used to subscribe (`VapidPkHashMismatch`), and the audience must be the push service origin. **Observed:** `web-push` 4.0.0 signs with `exp` = now + 12 hours and `aud` = the endpoint origin. **Judgement:** never rotate the VAPID key pair (it would orphan every subscription), and cache one JWT per push-service origin for a few hours.
- **Rate limits:** Apple: 429 "too many requests for the same destination", `TooManyRequests` "too many consecutive requests to the same device token". Chrome: since January 2026 flagged sites (many pushes and prompts relative to low engagement) get 429s above a limit of at least 1000 per minute ([Chrome](https://developer.chrome.com/blog/web-push-rate-limits)). A single-user app is nowhere near that. **Judgement:** the realistic risk is Apple's per-token limit when several Tasks fall due in the same minute, so space sends to one endpoint at least a second apart and merge a burst into one digest (section 7).
- **Status codes (documented):** RFC 8030 says an expired subscription gets **404** (7.3), and mentions 410 only for receipts. Apple documents **410** "The device token has expired". Google FCM docs treat **404** `UNREGISTERED` as dead and never mention 410. Treat 404 and 410 alike. 429 may carry `Retry-After` (RFC 8030 8.4).

## 2. Declarative Web Push on iOS 27, and a payload that also works in Brave

### Should Chronos use it? Yes.

- **Documented:** Declarative Web Push shipped in Safari **18.4** ([release notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes): "Added support for Declarative Web Push") and is available to Home Screen web apps on iOS ([WebKit](https://webkit.org/blog/16535/meet-declarative-web-push/)). The Safari 27 release notes ([27](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes), [27.1](https://developer.apple.com/documentation/safari-release-notes/safari-27_1-release-notes), [27.2](https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes), [27.3](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes)) contain no push change, so iOS 27 behaves as 18.4 did (**observed**: I searched all four for "push" and "notification"; the only hits were `history.pushState` and a URL-parser fix on `Notification`).
- **Why:** WebKit says there is "no penalty for service workers failing to display a notification; the declarative push message itself is used as a fallback", and "browsers do not have to apply their silent push penalties". It also survives Intelligent Tracking Prevention deleting the service worker, and "removal of that service worker registration will not affect the associated push subscription". For a reminder app whose entire value is that the buzz arrives, a notification that still works when the page code is broken or gone is the property to buy.
- **Cost:** the minimum iOS is 18.4, and the owner is on 27. No cost.

### The payload

The format is [Section 3.3 of the W3C Push API draft](https://www.w3.org/TR/2026/WD-push-api-20261121/) (working draft of 21 November 2026) and WebKit's implementation: top-level `"web_push": 8030` (**documented**: "the magic value that opts the rest of your push message into declarative parsing"); a `notification` object with a non-empty `title` and a required `navigate` URL; most other `NotificationOptions` members optional (`body`, `tag`, `data`, `icon`, `silent`, `lang`, `dir`); WebKit adds `app_badge`. Per the draft, a message that fails parsing is handled as a normal push message instead, and wrong-typed optional members are ignored.

Recommended Chronos payload (about 300 bytes; **observed** 294 bytes plaintext with a realistic `data` block):

```json
{
  "web_push": 8030,
  "notification": {
    "title": "Lecture 3 - BI-AG1",
    "body": "Starts 09:15, room T9:155",
    "navigate": "https://chronos.example/events/01J9ABCDEF?from=reminder",
    "tag": "ev-01J9ABCDEF-start",
    "silent": false,
    "data": { "v": 1, "kind": "event_start", "itemId": "01J9ABCDEF", "targetAt": "2026-12-23T08:15:00Z", "reminderId": "01J9XYZ" }
  }
}
```

- Absolute times, never "in 15 minutes": the message may arrive late (section 1).
- `navigate` must be an absolute URL (the only WebKit example is absolute). It opens the item, not the app root.
- `tag` and the `Topic` header come from the same stable key (section 7). `data` carries the ids for the service worker and the ack call.
- Nothing secret in the payload beyond what the lock screen may show. It is end-to-end encrypted to the device (RFC 8291), so the push services cannot read it, but the lock screen can.
- Leave `app_badge` out in Cut 1. A badge count computed at send time goes stale; the app can call `setAppBadge` when it opens. (**Judgement**)

### Brave and Edge

- **Observed in browser-compat-data 8.1.14:** `Notification.navigate` (Chrome false, Edge false, Safari 18.5, Firefox 158) and `window.pushManager` (Chrome false, Safari 18.4). Chromium has no declarative parsing, and I found no Chromium intent to prototype it (**reported absence**: one search of blink-dev and Chrome status pages).
- So in Brave the push event always reaches the service worker, and the **service worker must turn the declarative JSON into a notification itself**. The same JSON then works everywhere. This is the case WebKit calls backwards compatible: "If it arrives to an older browser, it’s handled imperatively by JavaScript as it always had been."
- **Chromium penalty (documented):** if the push event ends without a visible notification, Chrome shows its own "This site has been updated in the background" ([web.dev](https://web.dev/articles/push-notifications-handling-messages)). So the handler must always call `showNotification` inside `event.waitUntil`.

The service worker handler, the same code for every browser (**judgement**, untested):

```js
self.addEventListener("push", function (event) {
  var msg = event.data ? event.data.json() : null;
  var n = msg && msg.web_push === 8030 ? msg.notification : null;
  event.waitUntil(
    self.registration.showNotification(n ? n.title : "Chronos reminder", {
      body: n && n.body, tag: n && n.tag, silent: false, icon: "/icons/192.png",
      data: Object.assign({ navigate: n ? n.navigate : "/" }, n && n.data),
    })
  );
});
self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data.navigate));
});
```

- **Open question for the iPhone:** WebKit says that when a service worker exists, a push event is dispatched to it even for a declarative message, and "if the event handler displays a replacement notification properly, the proposed notification is ignored". The W3C draft says the event only fires when the message sets `mutable: true`. If WebKit follows its blog, the handler above runs on the iPhone too and must replace, not duplicate. Device test 1 confirms exactly one notification. **Judgement:** keep one code path and let the handler be the replacement; the declarative copy is the safety net.
- **Windows needs the browser process running.** web.dev: "The only time a push won't be received is when the browser is completely closed, i.e. not running", and it says the same applies on Windows ([FAQ](https://web.dev/articles/push-notifications-faq)). A Chromium developer thread says on Windows, macOS and Linux a service worker is only launched for a push if the browser is running. **Reported:** the "Continue running background apps when the browser is closed" setting matters; its default in Brave is unknown to me. Brave also needs "Use Google services for push messaging" (ADR 0001; **reported** by [Pushpad](https://pushpad.xyz/blog/does-brave-browser-support-web-push-notifications/), 2022). Device test 8.

## 3. Subscriptions: when they expire or vanish, how the server and the app notice, and the silent push penalty

### How a push subscription stops working

| Cause | iPhone (Home Screen app) | Brave / Edge on Windows |
| --- | --- | --- |
| **Owner deletes the Home Screen icon** | Subscription and site data go. Pushes to the endpoint then get a delayed 410, or keep getting 201. The daemon also ignores an "incoming push from unexpected app" when the web clip is no longer visible (**observed**, `WebPushDaemon::handleIncomingPush`). **Reported** by [OneSignal docs](https://documentation.onesignal.com/docs/web-push-for-ios): removing the icon deletes the subscription. | Uninstalling the PWA does not obviously remove the browser-level subscription (**unverified**). |
| **Notification permission turned off in iOS Settings** | The device **drops the push silently**: "Ignoring incoming push from app with invalid notification permission state" (**observed**, same function). The server still gets 201. `permissionState` then reads `denied` (**observed**: `getPushPermissionState` maps `UNAuthorizationStatusDenied` to `Denied`). | Permission `denied` in the browser: the browser deactivates the subscription (W3C draft: the user agent "MUST deactivate the affected subscriptions"). The push service answers 404 or 410 eventually. |
| **Silent push penalty** | WebKit counts pushes whose handler did not call `showNotification` in time. At the limit of **3**, "it will be unsubscribed from push" (**observed**: `maxSilentPushCount = 3` in `WebPushDaemonConstants.h`; the comment says "more than this many", but `PushService::incrementSilentPushCount` removes the records once the count is no longer below 3). The user sees nothing; the server later sees 410 or silence. | Chrome shows a generic "This site has been updated in the background" notification instead of removing the subscription (**documented**, web.dev). |
| **Service worker deleted** (Intelligent Tracking Prevention, browser data cleared) | With a declarative payload the subscription **survives** and still displays (**documented**, WebKit). Imperative-only handlers would stop working. | The subscription is tied to the service worker registration; clearing site data ("Forget me when I close this site" in Brave, "clear on close" in Edge, see `research/pwa-login-sessions`) deletes both. |
| **Push service expires it** | RFC 8030 7.3: "A push service MAY expire a subscription at any time." Apple documents 410 "The device token has expired". `expirationTime` exists in the API (Safari 16.4, Chrome 60) but is optional and I have no evidence either service sets it. | FCM treats a registration as stale after one month without connecting and expires Android ones after 270 days; on the web "the SDK refreshes the registration only when your app calls `register()`", so a browser that is never opened is not refreshed ([FCM](https://firebase.google.com/docs/cloud-messaging/manage-tokens)). That describes the FCM SDK, not raw Web Push; applicability to Brave endpoints is **judgement**. |
| **VAPID key changed** | 400 `VapidPkHashMismatch` (**documented**). | Probably 403 from the push service (**judgement**). |

### How the server finds out

Status handling (a synthesis of RFC 8030, Apple and FCM documentation, plus the reports named):

| Response | Meaning | Server action |
| --- | --- | --- |
| 201 | Accepted by the push service | Record `sent`. **Not proof of display.** Apple has been reported to answer 201 for replaced and dead subscriptions ([forum thread 719990](https://developer.apple.com/forums/thread/719990), WebKit bug [249766](https://bugs.webkit.org/show_bug.cgi?id=249766), resolved WONTFIX). |
| 404, 410 | Subscription gone | Delete it now. Never retry. Mark the Device "needs re-enabling". A WebKit engineer said the 410 may be delayed non-deterministically on purpose for privacy and is not guaranteed (**reported**, bug 249766). |
| 400, 413 | Our request is wrong (bad TTL, bad Topic, payload too large, key mismatch) | Do not retry. This is a bug, or a key mismatch, which means resubscribe. Alert. |
| 401, 403 | VAPID or JWT problem (wrong audience, expired `exp`, clock skew) | Do not delete the subscription. Alert; check the host clock. |
| 429 | Rate limit | Wait for `Retry-After`, retry until the reminder stops being useful. |
| 5xx, network error | Push service trouble | Retry with backoff until the reminder stops being useful. |

Because deletion on 404 and 410 is not reliable on Apple, **the server cannot be the only detector.**

### How the app finds out, and how the server learns the truth

- **Reported, from a WebKit engineer (bug 249766):** send the current `PushManager` subscription to the backend on each visit and prune any that do not match. I adopt this as the primary mechanism on iOS.
- On every launch and foreground (throttled to once per hour) call `registration.pushManager.getSubscription()` and `permissionState()`, and POST them with the stored Device id. The server (a) upserts the subscription, (b) deletes any other subscription held for that Device, (c) records `last_confirmed_at` and the reported permission.
- If permission is granted but there is no subscription, subscribe again and send it (**unverified:** whether iOS needs a user gesture to re-subscribe when permission is already granted; Apple wants the first call inside a gesture handler, so keep an "Enable reminders" button as the fallback). If permission is `denied`, say so in Settings and on Today: "Reminders are off on this iPhone".
- `pushsubscriptionchange`: the event class ships in Chrome 138 and Edge, and the event is listed for Safari on macOS only (**observed**, browser-compat-data 8.1.14: Safari iOS false). Use it in the service worker for Chromium, but do not depend on it on the iPhone.
- **Device list in Settings** (spec change): each Device shows its platform, push service host (`web.push.apple.com`, `fcm.googleapis.com` or another), when it was last confirmed, when a push last got 201, the last failure, and a "Send test reminder" button. A Device not confirmed for a week whose history is all 201s is the visible symptom of a silent failure.
- **Optional delivery receipt from the device (judgement, unverified):** the service worker may POST a tiny acknowledgement (`reminderId`) after `showNotification`. This tells the server a reminder really appeared, which a 201 cannot. It costs a fetch inside the push event (the daemon holds a 10 second transaction open for an incoming push, `s_incomingPushTransactionTimeout`, **observed**; that this bounds the service worker is **unverified**) and must never block or fail the display. Test it before adopting. If it works, three missing acknowledgements in a row is a good trigger for a "reminders may not be arriving" warning.

### The silent push penalty and what follows from it

- **iPhone:** an imperative push handler that fails to show a notification in time counts as a silent push, and three of them remove all of the origin's subscriptions (**observed** constants). Declarative messages are exempt: "browsers don’t have to apply their “silent push penalties” to Declarative Web Push messages" (**documented**). That is a second reason to use them.
- **Chromium:** a generic notification appears, which is ugly but harmless.
- **Rule for the server:** never send a push that is not a reminder (no "sync now", no data-only cancellation, no keep-alive). Any future use of push to trigger sync in Cut 2 must show a visible notification, or must not use push.

## 4. Actions: "Done" or "Snooze" on the notification

- **iPhone: no.**
  1. The Notifications API `actions` member is not implemented: `NotificationOptions.idl` has `// sequence<NotificationAction> actions` commented out (**observed**, WebKit main), and so are `renotify`, `requireInteraction`, `timestamp` and `badge`.
  2. The daemon builds the system notification with the category `webpushdCategory`, created with `actions:@[]` (**observed**, `WebPushDaemon::showNotification`), so no buttons can appear. It also never sets an interruption level (section 6).
  3. browser-compat-data 8.1.14 has `Notification.actions` false for Safari and Safari iOS, and `NotificationEvent.action` false.
  4. The Safari 27 release notes list no notification change.
  WebKit main is not the exact iOS 27.x build, so 1 and 2 are strong evidence rather than proof. The declarative format in the W3C draft does define `actions` (each with its own `navigate`), but WebKit does not parse them.
- **Brave and Edge on Windows: yes, in principle.** `Notification.actions` since Chrome 53 and Edge 18, `NotificationEvent.action` since Chrome 48 (**observed**, browser-compat-data). web.dev says to check `Notification.maxActions` for the limit, promises no fixed number, and notes that macOS system notifications do not support actions ([web.dev](https://web.dev/articles/push-notifications-display-a-notification)). **Unverified:** that Brave on Windows 11 draws the buttons, and how many.
- **What "Done" would involve:** the `notificationclick` handler reads `event.action` and calls the API with the session cookie. It needs a valid login, a connection and an idempotent endpoint. Cut 1 already requires a connection to tick a Task. "Snooze" has no equivalent on the iPhone.
- **Judgement:** in Cut 1 the notification only opens the item (`navigate`). Treat Windows-only action buttons as a later enhancement, because a feature that works on one device and not the other makes reminders behave differently on the phone the owner mainly uses. For snooze on the iPhone, put a "Remind me later" control on the opened Event or Task that creates a one-off reminder.

## 5. Scheduling: pg-boss, Graphile Worker, or a polling loop on PostgreSQL

Versions checked on 2026-12-23: **pg-boss 12.43.0** (published 2026-12-17; Node 22.12 or later, PostgreSQL 13 or later), **Graphile Worker 0.18.1** (2026-12-02; Node 22.18 or later), **web-push 4.0.0** (2026-11-06, ESM only; released nearly three years after 3.6.7), `@nestjs/schedule` 12.0.5 (in-process timers only, nothing persisted). I ran the first two against a real PostgreSQL (the `embedded-postgres` npm package; it reported "PostgreSQL 19.0", a development build, which is fine for behaviour tests and says nothing about production).

What the reminder system needs from the scheduler: fire close to the target time; move or cancel when an Event or Task changes (including when an Import changes it, every 3 hours); survive a restart or deploy; cope with a missed due time; never send the same reminder twice; and use one trustworthy clock.

### Comparison

| | pg-boss 12 | Graphile Worker 0.18 | Reminder table + poller in NestJS |
| --- | --- | --- | --- |
| **Moved Event** | `upsert()` or `update()` by `singletonKey` changes `startAfter` **in place** (**observed**: same job id, new time). Only for jobs not yet started. If the job is already running, a **new job is inserted and both run** (**observed**). | `addJob` with the same `jobKey` replaces `run_at` in place (**observed**); `preserve_run_at` keeps the old time (**observed**); `remove_job` cancels a pending job (**observed**). If the job is already running, the replacement is scheduled as a **separate job and both run** (**observed**, as the [docs](https://worker.graphile.org/docs/job-key) say). | An `INSERT ... ON CONFLICT DO UPDATE ... WHERE state = pending` moves the row (**observed**, test t6); cancelling is an `UPDATE`. All inside the same transaction as the Event edit or the Import apply, so there is nothing to keep in sync. |
| **Restart or crash mid-send** | A hard-killed worker left the job `active` until its `expireInSeconds` (**observed**: reclaimed 6.0 s after the kill with a 5 s expiry; `retryCount` went 0 to 1). The **default expiry is 15 minutes**, so set it to about a minute. Optional `heartbeatSeconds` (minimum 10) detects dead workers sooner. | A job locked by a crashed worker is handed out again only after the lock is **4 hours** old: `get_job(..., job_expiry interval = interval '4 hours')` (**observed** in the shipped SQL; I did not wait it out, and I found no option that changes it). A reminder stuck for 4 hours is useless. | State lives in the row. A lease (`lease_until`) lets another tick re-claim after, say, 60 seconds (**observed**: a poller that died holding 15 claimed rows released them when its lease expired). |
| **Missed due time** | A job whose `startAfter` is in the past runs as soon as a worker starts (**observed**). The handler is not given `startAfter` (**observed**), so the target time must be in the payload. Unrun jobs are deleted after `retentionSeconds` (default 14 days). | A past `run_at` runs immediately (**observed**). | `fire_at <= now()` is claimed on the first tick after start. The lateness rule (section 7) lives in our code, as it must with the other two. |
| **Duplicates** | At least once. A retry after a crash re-runs the handler. `short` and `stately` queue policies reject a second job with the same `singletonKey` (**observed**: `send` returned null); the `standard` policy does not (**observed**). | At least once, same caveat. Key dedupe as above. | Unique key on the row, `FOR UPDATE SKIP LOCKED` claims, lease. Four concurrent pollers claimed 286 of 300 rows exactly once each (**observed**; the other 14 were the dead poller's batch). One row was handed out twice after the dead poller's lease expired: the at-least-once window, same as the libraries. |
| **Clock change** | Every pg-boss timestamp goes through `job_now()`, which is PostgreSQL `now()` (**observed** in `plans.js`). A manual `TestClock` exists for tests. | PostgreSQL `now()` unless `useNodeTime` is set (**documented** in the type definitions). | PostgreSQL `now()` if we write it that way. |
| **Moving parts** | New `pgboss` schema with its own migrations, supervisor and maintenance timers; a second record of "what is scheduled". Transactional sends through Prisma are advertised on [pgboss.io](https://pgboss.io/). | New `graphile_worker` schema, its own migrations and workers. | One table, one ledger table, about 100 lines of claim, lease and backoff code that we own and test. |
| **Fit for Chronos** | Good fallback. | Weakest: the 4 hour crash lock. | Recommended. |

### Reading the table

- **Both libraries solve "run this later, once, with retries". Neither solves the hard part of reminders, which is deciding what should exist.** After an Import changes an Event, a Subject is merged or a Task is ticked, the set of wanted reminders changes. Someone must compute "this Event should have an `event_start` reminder at 08:15 UTC, unless it is Cancelled, soft-deleted or in the past" ([ADR 0004](../docs/adr/0004-imports-keep-owner-edits.md) and #19). That derivation is the same code in all three designs. In the third it writes straight to the table the poller reads. In the others it must also call the queue, and the "already running" case produces duplicate runs that our own ledger has to catch anyway.
- **Clock change.** All three read time from PostgreSQL, so only the database host clock matters. A step forward makes rows due (the lateness rule decides what to do). A step backward delays reminders by the size of the step. Slewing by NTP is harmless. The application host clock still matters for one thing: it signs the VAPID JWT, and a wrong clock gives 401 or 403 from the push service (section 3). Run NTP on the host and alert on 401 and 403. **Daylight saving is not a clock change but is the same kind of trap:** repeating Events must be expanded in the owner's IANA zone (Europe/Prague) so a lecture at 09:15 stays at 09:15 across the March and October switch. Store the instant in UTC, derive it from local time with a zone-aware library, never by adding 7 x 24 hours. (**Judgement**)
- **Poll latency.** pg-boss polls every 2 seconds by default and can go down to 0.5 seconds; it fired 51 ms after the target with a 0.5 s interval (**observed**). A 10 second poll on our own table is plenty for a reminder that goes through Apple and Google anyway. An in-process wake-up after each commit and a `setTimeout` to the next `fire_at` would be refinements; they are not needed.
- **The scheduler needs an always-on host.** ADR 0001 already says so. [`research/free-hosting`](https://github.com/MatyasMayer/Chronos/blob/research/free-hosting/research/free-hosting.md) lists hosts that sleep when idle (Render, Supabase) and Oracle's idle-VM reclamation, which hits exactly a single-user app. A sleeping scheduler silently drops reminders, and none of the three options notices. Show "last scheduler tick" in Settings and add an external uptime check. (**Judgement**)
- **Why not Graphile Worker.** Everything above fits both libraries except the crash lock. If the owner prefers a library, pg-boss is the better one for this job.

## 6. Focus and quiet hours: what the web can and cannot do

- **What the owner controls on the iPhone (documented):** web app notifications "integrate with Focus, allowing users to precisely configure when or where to receive them", the Focus settings follow the Manifest ID across devices, and each web app has its own entry in Settings, Notifications ([WebKit, Web Push for Web Apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). So a Sleep or Do Not Disturb Focus will hold or mute Chronos reminders unless the owner allows Chronos in that Focus. **Reported** in one forum thread: a test phone left on Do Not Disturb explained missing pushes.
- **What Chronos cannot do (observed):** `WebPushDaemon::showNotification` builds the system notification from `title`, `body`, `badge`, a "from (app name)" subtitle, the app icon, a unique request id and a default sound unless `silent` is true. It sets **no interruption level and no relevance score**. So the web cannot mark a reminder Time Sensitive and cannot break through a Focus. There is no API to read whether a Focus is on. Notification Summary and Scheduled Summary are iOS features the owner can turn on for any app; that they apply to a web app is **unverified** (device test 6).
- **Quiet hours as a server feature:** feasible, because the server decides when to send, and the only per-message control is `silent: true` (no sound; `silent` is supported since Chrome 43 and Safari 16.6). Two ways to do it, and the choice is **judgement**:
  - **Defer** the reminder to the end of quiet hours. This breaks the promise that "Event starting" arrives on time, and a deferred reminder may be useless. Not recommended.
  - **Send silent.** The notification still arrives and sits in Notification Center, with no sound. Recommended, as a Cut 5 setting ("full reminder settings"). In Cut 1, rely on the owner's Focus and Sleep schedule.
- **Windows:** Do Not Disturb and Focus assist route toasts to the Action Center. This is general Windows behaviour that I did not verify here, and Chronos cannot override it either.
- **Duplicate buzzing on two devices** is a Focus-adjacent problem: both the iPhone and the PC will ring. A per-Device "Reminders on this device" switch (spec change) is the control.

## 7. Recommended design

### 7.1 Scheduler

A **reminder table in the main PostgreSQL**, filled by a single `reconcileReminders(item)` function that runs **in the same transaction** as every Event or Task write and every Import apply, and polled by an in-process loop. No queue library.

- **Row identity:** `(item_id, kind, occurrence_key)` is unique, where `kind` is `event_start` or `task_due` and `occurrence_key` identifies the occurrence (for a repeating Event, the original date of that occurrence, so moving one occurrence keeps its row). The row stores `target_at` (start or due instant, UTC), `fire_at`, `useful_until`, `state` (`pending`, `sending`, `sent`, `expired`, `cancelled`), `lease_until`, `attempts` and `sent_for_target_at`.
- **What gets a row:** future, non-deleted, non-Cancelled, open items (a ticked Task gets none). Repeating Events are expanded for the next 14 days, topped up daily and at start-up, in the owner's IANA zone. Everything else is `cancelled` in the same transaction that changed it. A moved item updates `target_at` and `fire_at` in place while pending, and re-arms a `sent` row if the new `target_at` differs from `sent_for_target_at` and is still in the future.
- **The loop:** every 10 seconds claim up to 25 due rows with one statement (an `UPDATE` over a subselect of `state = pending AND fire_at <= now() AND lease free`, ordered by `fire_at`, `FOR UPDATE SKIP LOCKED`, setting a 60 second lease). **Observed** to claim each row once under four concurrent pollers. It tolerates two app instances during a deploy.
- **At claim time** re-read the item inside the transaction: if it was deleted, Cancelled, ticked or moved since, cancel or re-arm instead of sending. This closes the window between an Import and a send.
- **Prisma:** claim with `$queryRaw` (Prisma has no `SKIP LOCKED` in its query API); everything else is ordinary models.
- **Fallback:** if the owner prefers a library, use pg-boss 12 with `expireInSeconds` near 60, queue policy `short` and `singletonKey` = the reminder key, and keep the same table and ledger as the source of truth. Do not use Graphile Worker for this.

### 7.2 Delivery rows, sending and the payload

- **Fan-out:** for each claimed reminder, one `reminder_delivery` row per active push subscription of every Device with reminders enabled, unique on `(reminder_id, push_subscription_id, target_at)`. Mark it `sending` **before** the HTTP call and `sent` after the 2xx.
- **Request:** the declarative JSON from section 2, `Content-Encoding: aes128gcm`, and these headers:

| | Event starting | Task due |
| --- | --- | --- |
| `fire_at` | start minus the lead time chosen in #21 | the due instant, or the default hour for a date-only due date (#21) |
| `useful_until` (**judgement**, defaults for #21 to confirm) | start + 5 minutes | fire time + 6 hours (after that the overdue state on Today is the signal, [ADR 0004](../docs/adr/0004-imports-keep-owner-edits.md)) |
| `TTL` | seconds until `useful_until` at send time, minimum 1, maximum 24 hours; never the library default | same |
| `Urgency` | `high` | `high` |
| `Topic` | first 32 characters of base64url(SHA-256(`kind:item_id:occurrence_key`)); **observed**: the test produced a valid 32 character value | same |
| `tag` (in the payload) | `ev-(item id)-start`, stable | `task-(item id)-due`, stable |
| VAPID | one key pair for the life of the app; JWT cached per push-service origin for about 6 hours | same |

- **Burst rule (judgement):** space sends to one endpoint at least 1 second apart. When one claim holds 3 or more reminders for the same Device within 60 seconds (Tasks sharing a due time, or a start-up after downtime), send **one digest** ("3 Tasks due at 23:59", `navigate` to Today) and mark the rows `sent`. This respects Apple's per-token 429 and its one-stored-notification behaviour.
- **Retries:** network errors, 429 and 5xx retry after 5 s, 30 s, 2 min and 10 min, honouring `Retry-After`, and stop at `useful_until` (state `expired`). 404 and 410 delete the subscription. 400 and 413 do not retry. 401 and 403 alert and keep the subscription.
- **Client:** the service worker handler from section 2 for every browser; `notificationclick` opens `navigate`; on app open, close delivered notifications whose item is now done or moved.

### 7.3 Subscription lifecycle

1. **Enable:** an "Enable reminders" button on the Device (a direct user gesture, which Apple requires) calls `requestPermission()` and `subscribe({ userVisibleOnly: true, applicationServerKey })`. On the iPhone this works only from the Home Screen app. POST the subscription with the Device id.
2. **Confirm:** on every launch and foreground, at most hourly, POST the current subscription and `permissionState`. The server upserts, deletes any other subscription of that Device, and stamps `last_confirmed_at`. A missing subscription with granted permission: resubscribe silently, else show "Enable reminders".
3. **Chromium extra:** a `pushsubscriptionchange` handler resubscribes and POSTs the old and new endpoints.
4. **Remove:** 404 or 410, signing a Device out, or revoking its login session deletes the subscription (also required by `research/pwa-login-sessions`).
5. **Surface:** Settings, Devices, shows state and last confirmation; Today shows a banner when this Device has reminders off or has lost its subscription. A "Send test reminder" button exercises the whole path.
6. **Never send a non-reminder push** (section 3).

### 7.4 Late and duplicate rules

**Late**

1. A row is sent only while `now() <= useful_until`; otherwise it becomes `expired` and nothing is sent.
2. A late but still useful reminder is sent with its true remaining TTL and the same absolute-time text.
3. Past, soft-deleted and Cancelled items get no reminder ([ADR 0004](../docs/adr/0004-imports-keep-owner-edits.md), [#19](https://github.com/MatyasMayer/Chronos/issues/19)).
4. An imported item can be up to 3 hours out of date against its source; the reminder uses what Chronos knows, which is the limit accepted in #19.
5. After a scheduler outage, expired reminders are not replayed by push; the app shows a "reminders were delayed" notice and Today shows the schedule and overdue Tasks.

**Duplicate**

1. One row per `(item, kind, occurrence)`; one send per `target_at`.
2. A claim lease makes concurrent pollers safe.
3. The delivery ledger is unique per subscription and `target_at`. A crash while `sending` is retried once after the lease, accepting a possible double. A duplicate is cheaper than a lost reminder, and duplicates collapse because the `Topic` and `tag` are stable.
4. A reminder to two Devices is intended; each Device has its own switch.
5. A moved item re-arms; it never adds a second pending row.

## 8. Device tests (short list)

Run these on the iPhone 14 (iOS 27, Home Screen app) and the Windows PC (Brave, then Edge) with the throwaway test app pattern from [#20](https://github.com/MatyasMayer/Chronos/issues/20): a page that subscribes and a tiny server that sends chosen headers and payloads. Record the HTTP status of every send.

1. **iPhone, app force-closed, service worker installed:** send the declarative payload. Exactly one notification? Does a tap open the standalone app on the `navigate` URL (not Safari)? Repeat with the service worker unregistered.
2. **iPhone offline stacking:** Airplane Mode, send 3 pushes with different `Topic`, reconnect: how many appear, in what order? Repeat with the same `Topic`. Repeat with TTL 60 and a 5 minute outage: none should appear.
3. **Latency:** locked screen, idle 30 minutes, Low Power Mode on and off, 10 sends each at `Urgency: high` and `normal`. Record send to display time.
4. **Tag:** two pushes with one `tag` while the first is still shown: replaced or stacked? Does `getNotifications()` plus `close()` on app open remove it?
5. **Dead endpoints:** (a) turn notifications off in iOS Settings, then send: status code, and does `permissionState` read `denied`? (b) delete the Home Screen icon and send once a day for 3 days: 201 or 410, and when? (c) reinstall and see whether the old endpoint is replaced.
6. **Focus:** Sleep Focus with Chronos allowed and not allowed, and Scheduled Summary on: what happens to a reminder and to `silent: true`?
7. **Burst:** 6 sends to the iPhone endpoint within one second: any 429 or `TooManyRequests`? Are all shown?
8. **Windows, Brave and Edge:** push while (a) the Chronos window is open, (b) the window is closed but the browser runs, (c) the browser is fully quit, (d) after a reboot. Brave with "Use Google services for push messaging" on and off. Note each endpoint host.
9. **Windows actions:** `showNotification` with two actions: are buttons drawn, what is `Notification.maxActions`, does `notificationclick` report `event.action`?
10. **Re-subscribe and ack:** with permission already granted and no subscription, does `subscribe()` work without a tap on iOS? Can the service worker POST an acknowledgement from the push event with the app closed?

## 9. Proposed conclusions

For the owner to adopt or drop. Each is labelled.

**ADR**

1. **ADR: Reminders are rows in PostgreSQL, sent just in time by an in-process poller.** A `reminder` table derived from Events and Tasks inside the same transaction as every edit and Import apply; claimed with `FOR UPDATE SKIP LOCKED` and a lease; no queue library (pg-boss 12 is the named fallback; Graphile Worker is rejected for its 4 hour crash lock). Extends [ADR 0001](../docs/adr/0001-pwa-only-no-native-wrapper.md) and relies on [ADR 0002](../docs/adr/0002-postgres-over-sqlite.md). No conflict with any ADR. It supports [ADR 0004](../docs/adr/0004-imports-keep-owner-edits.md): Cancelled and soft-deleted items cancel their rows in the same transaction.
2. **ADR: The reminder push message.** Standard declarative JSON (`web_push: 8030`) handled by one service worker path for every browser; `TTL` = time until the reminder stops being useful (never the library default, never 0); `Urgency: high`; stable `Topic` and `tag`; absolute times in the text; `navigate` opens the item; no action buttons in v1; never send a push that is not a visible reminder.
3. **ADR: Push subscriptions are confirmed by the app, not trusted from the push service.** The app reports its subscription and permission on every launch and foreground; 404 and 410 delete a subscription; a 201 is not proof of display; one subscription per Device; never rotate the VAPID key pair.

**Glossary term**

4. **Reminder:** a planned notification for one Event or Task, of kind "Event starting" or "Task due", with a target time and a time after which it is no longer useful.
5. **Device:** one installed Chronos on one phone or computer, which holds its own Pins and receives its own Reminders. Pin already says "per-device". Note that **Import** lists "subscription" under _Avoid_, so the browser object should be called a push subscription only in technical writing, and the owner-facing term should be Device.

**Spec change**

6. **Settings, Devices:** list each Device with platform, push service host, last confirmed time, reported permission, last send status, a per-Device "Reminders on this device" switch and "Send test reminder". Show "last scheduler tick" and a count of pending Reminders.
7. **Enable-reminders flow:** a button on the Device (user gesture); on the iPhone it needs the Home Screen app. Today shows a banner when this Device has reminders off, lost its subscription, or has not confirmed for a week.
8. **Reminder rules for [#21](https://github.com/MatyasMayer/Chronos/issues/21):** the defaults in 7.2 (useful-until windows, burst digest), the late and duplicate rules in 7.4, absolute times in the text, and "tap opens the item".
9. **Quiet hours** in Cut 5 as "send silent", not "defer"; Windows-only action buttons only as a later enhancement; "Remind me later" as a control on the opened item rather than a notification action.
10. **Hosting requirement:** the host must keep the NestJS process running with no idle sleep or idle reclamation, because it is the only thing that can fire a reminder (feeds the free-hosting decision; ADR 0001 already implies it).

## 10. What stays unverified

- Whether Apple's one-stored-notification-per-app rule (documented for native APNs) applies to web push, and whether it is per Topic, per subscription or per app (device test 2).
- Whether `tag` replaces a shown notification on iOS, and whether `getNotifications()` plus `close()` clears it (test 4).
- Whether the iPhone dispatches the push event to the service worker for a declarative message when `mutable` is not set, and whether the handler then replaces cleanly (test 1).
- iOS delivery latency and drops under Low Power Mode and idle (test 3), and the real 429 behaviour (test 7). Forum reports exist (for example [thread 802239](https://developer.apple.com/forums/thread/802239), which I could not read in full because it returned HTTP 429 when fetched), but none is a measurement for web push.
- Whether Brave on Windows draws action buttons, and its behaviour when the browser is closed or after a reboot (tests 8 and 9). The "Continue running background apps" default in Brave and Edge, and whether Edge uses a Microsoft push service rather than FCM.
- Whether iOS lets `subscribe()` succeed without a gesture when permission is already granted (test 10), and whether the service worker can acknowledge from a push event.
- The 4 hour Graphile Worker lock: read in the SQL, not waited out, and I did not find an option that changes it.
- Whether the WebKit main branch I read matches the exact iOS 27.x build (actions, silent push count, daemon behaviour). The Safari 27 release notes are consistent with no change.
- The values in 7.2 (5 minute and 6 hour useful-until windows, 10 second poll, 3-reminder digest rule) are judgement for [#21](https://github.com/MatyasMayer/Chronos/issues/21) to confirm, not findings.
- How Chrome and Brave treat `Urgency`: no document found.
- pg-boss and Graphile Worker were tested against an embedded PostgreSQL 19 development build, not the production version.

## Appendix: experiments and sources

All experiments ran on 2026-12-23 in a temporary directory outside the repository (Node 26.13.1, npm 11.20.0, Windows 11). The scripts are not committed.

- **t1, pg-boss 12.43.0:** dedupe by queue policy; `upsert` moving `startAfter`; `deleteJob`; a past-due job on start; firing precision.
- **t2, pg-boss crash:** a child process took a job and was hard-killed; a second worker reclaimed it after `expireInSeconds`.
- **t3, Graphile Worker 0.18.1:** `job_key` replace, `preserve_run_at`, `remove_job`, replace while running, past `run_at`.
- **t4, pg-boss:** `upsert` while the job is active inserts a second job; `findJobs` filters with `key`, not `singletonKey` (my first attempt used the wrong name and matched everything).
- **t5, web-push 4.0.0:** headers, defaults (TTL 2419200, Urgency normal), Topic length, JWT claims, payload sizes.
- **t6, reminder table:** `ON CONFLICT` move while pending; four concurrent pollers with `SKIP LOCKED`; a poller that died mid-batch; lease expiry.

Sources read directly: RFC [8030](https://www.rfc-editor.org/rfc/rfc8030), [8291](https://www.rfc-editor.org/rfc/rfc8291), [8292](https://www.rfc-editor.org/rfc/rfc8292); Apple Developer documentation (sending web push, APNs requests, APNs metrics, the Safari 18.4, 27, 27.1, 27.2 and 27.3 release notes); WebKit blog posts [13878](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) and [16535](https://webkit.org/blog/16535/meet-declarative-web-push/); WebKit source (`WebPushDaemon.mm`, `PushService.mm`, `WebPushDaemonConstants.h`, `NotificationOptions.idl`, `Notification.idl`); the W3C Push API working draft of 2026-11-21; MDN browser-compat-data 8.1.14; FCM documentation (message lifespan, collapsible messages, token management); the Chrome blog on push rate limits; web.dev push articles; the pg-boss 12.43.0 and Graphile Worker 0.18.1 packages and documentation; the web-push 4.0.0 package.
