# What can quick capture use on the iPhone and in Brave?

Research for [What can quick capture use on the iPhone and in Brave?](https://github.com/MatyasMayer/Chronos/issues/58), the facts behind [How do links and files get into Chronos?](https://github.com/MatyasMayer/Chronos/issues/23). Researched 2026-12-23. Terms follow `GLOSSARY.md`; "capture" is not a glossary term yet (see the proposals at the end).

## TL;DR

- **iPhone:** a Shortcut in the share sheet is the route. It can send a link, text, an image or a file to a Chronos API with an `Authorization` header, as a multipart form. Apple documents the building blocks; nobody documents the size ceiling. The share-sheet run has limited memory, so big files belong in the app's own file picker. A Shortcut cannot reliably open the Home Screen app afterwards, so design it to finish without opening Chronos.
- **Brave on Windows:** do not count on `share_target`. Chromium has no Windows share-sheet registration for it (Edge has its own). `file_handlers` and `launch_handler` parse and the APIs exist in Brave 159, but I could not install an app to see them work. Paste, drag and drop and a file button work and were already tested in the earlier research.
- **Login-walled pages (Moodle):** the SingleFile extension can upload to a custom endpoint with a token. Tested end to end in Brave 159 (throwaway profile): it POSTs `multipart/form-data` with an `Authorization: Bearer` header, one file field holding the single-file HTML, and one field holding the page URL. The logged-in content was in the file. A bookmarklet is a worse fit than a small own extension, and neither is needed for v1.
- **Email-in:** possible, but it needs a domain, an MX record and either inbound port 25 or a forwarding service. It adds little over the Shortcut. Leave it out of v1.
- **OCR:** tesseract.js with Czech and English (`ces+eng`) is good enough and light enough for a small server: 0.3% character errors on clean rendered slides, about 0.4 to 0.9 s per slide image and 6.5 s per dense A4 page at 300 dpi on a fast desktop core, 230 MB peak memory. The iPhone's own text recognition covers Czech on iOS 26 and later, but only inside Shortcuts, so it does not replace server OCR.

## How to read this

Every claim carries one of four labels.

- **Observed:** I ran it on this Windows machine on 2026-12-23. Brave: install directory `159.1.101.68`, reporting Chromium `159.0.8154.113`, headless, a throwaway profile deleted afterwards, localhost servers. Node 26.13.1. CPU Intel i3-12100F (8 threads), 16 GB RAM. Each test ran once or a few times.
- **Documented:** stated by the vendor or the project (Apple, WebKit, Chromium docs, Microsoft, Cloudflare, SingleFile source and README).
- **Reported:** from a forum, a blog or a user. Treat as a lead.
- **Judgement:** my reading of the evidence.

Nothing was installed into the owner's real browsers, no owner profile was used, and no system setting was changed. I had no iPhone, so every iPhone behaviour below is documented or reported, not observed.

## 1. iPhone: a Shortcut in the share sheet

### Can an iOS 27 Shortcut send a link and a file to a Chronos API with a token?

- **Documented:** the "Get Contents of URL" action can use POST, PUT or PATCH, and then offers a Request Body of JSON, Form or File ([Apple: Request your first API](https://support.apple.com/guide/shortcuts/apd58d46713f/ios)). That page does not mention headers, size limits or any ceiling.
- **Documented:** a shortcut appears in the share sheet when "Show in Share Sheet" is on, and "Accepted Types" limits what it receives. The types include Safari webpages, URLs, Images, Files, PDFs, Media and Text ([Apple: input types](https://support.apple.com/guide/shortcuts/apd7644168e1/ios)). A shortcut that accepts images also shows when sharing a webpage in Safari.
- **Reported:** sending an `Authorization: Bearer` header from this action is the normal pattern for self-hosted apps. I found no published Karakeep share-sheet shortcut, but Karakeep's API is Bearer-only and Drafts and Linkding shortcuts exist ([Karakeep API](https://docs.karakeep.app/api/karakeep-api)). Paperless-ngx documents a multipart `document` field for upload ([Paperless REST API](https://paperless-ngx.readthedocs.io/en/beta/api.html)) and a community shortcut uses it.
- **Reported:** older Apple Community threads describe bugs with JSON bodies and with a custom `Content-Type` on form bodies. One workaround was to send the form as a File body in `key=value&key=value` form. These threads predate iOS 27, so a real-device test must settle them. I could not open the threads themselves; they came through search summaries.
- **Judgement:** a Form body with a `url` or `text` field and a `file` field, plus a Bearer header, is the shape to build and test. It matches what Chronos's endpoint would accept from SingleFile (section 3), so one endpoint serves both.
- **Documented:** for a Safari webpage the shortcut gets the URL and can read the page details. The action "Run JavaScript on Web Page" can read the logged-in page in Safari (for example its HTML or selected text). It needs "Allow Running Scripts" turned on in the advanced settings of Shortcuts, and its input must be the Safari webpage ([Apple: Run JavaScript on Web Page](https://support.apple.com/en-euro/guide/shortcuts/apdb71a01d93/ios)). That returns the raw page, not a self-contained snapshot, so it is a fallback for login-walled pages on the iPhone.

### How is it installed and updated?

- **Documented:** share it as an iCloud link (the recipient taps "Get Shortcut") or as a `.shortcut` file. Apple receives a copy of a file shared to "Anyone" for validation ([Apple: Share shortcuts](https://support.apple.com/guide/shortcuts/apdf01f8c054/ios)). The current page describes no update path for recipients. Older versions of the guide mention turning on iCloud sync and allowing untrusted shortcuts; the current page does not.
- **Documented:** "import questions" blank a field when the shortcut is shared and ask the importer for it, so a personal value stays out of the shared copy ([Apple: import questions](https://support.apple.com/guide/shortcuts/add-import-questions-to-shared-shortcuts-apdf330fd3a0/ios)).
- **Judgement:** with one owner, the simplest install is to build the shortcut by hand once on the phone, or import a link with the server address and token as import questions, so the token never sits in a shared link. There is no automatic update, so a change to the endpoint means editing or re-importing the shortcut. Keep the endpoint versioned and backwards compatible, and keep the shortcut dumb: one request, one notification.
- **Judgement:** a capture-only token, separate from the login session, limits the damage if the phone is lost or the shortcut is shared by mistake (see the proposals).
- **Documented:** the iOS 27 "Describe a Shortcut" builder needs an iPhone 15 Pro or newer ([MacRumors guide](https://www.macrumors.com/guide/ios-27-shortcuts/)), so the owner's iPhone 14 does not get it: assume manual building. I found nothing in the iOS 27 notes that changes "Get Contents of URL" ([Apple: what is new in 27](https://support.apple.com/en-us/149045)).

### Size limits

- **Documented:** shortcuts started from the share sheet have a limited amount of memory, and processing large data "may quit unexpectedly when run from another app". Apple's fix is a "Continue Shortcut in App" action, which moves the rest of the run into the Shortcuts app "where more memory is available" ([Apple: run from other apps](https://support.apple.com/en-kg/guide/shortcuts/apd163eb9f95/3.5/ios)). Apple publishes no byte limit for the upload action itself.
- **Reported, not Shortcuts-specific:** a developer forum answer gives about 30 MB for SiriKit intent extensions, and a Trello bug report about 120 MB for a share extension. Use them only as a hint that tens of megabytes is where the risk starts.
- **Judgement:** treat the Shortcut as the route for links, text, photos and small files. Send big PDFs and video through the app's file picker, with the resumable upload planned in [How do large Offline copies work in a PWA?](https://github.com/MatyasMayer/Chronos/issues/28). The real ceiling needs a device test (list at the end).
- **Judgement:** the server needs its own limit and a clear error, and the Shortcut should show the server's message in a notification.

### Can it open the installed Home Screen app?

- **Documented:** nothing. Apple documents no way to open a Home Screen web app from a shortcut or another app. The "Open URLs" action is documented for app URL schemes.
- **Reported:** since iOS 16.4 a `webapp://` URL built from the app's address opens the installed web app when run from Shortcuts, but it cannot deep link and loads the home page ([one sec help](https://feedback.one-sec.app/help/articles/9588274-using-one-sec-with-progressive-web-apps-pwas-ios); a Discourse report says the same, which I could not open). Two people on a Glide thread say it worked in the iOS 26 beta in June 2025 and failed in April 2026 with "Safari cannot open the page bc the address is invalid" ([Glide forum](https://community.glideapps.com/t/ios-26-beta-opening-an-installed-web-app-with-an-open-url-action/82464)). A developer thread says iOS 18 offers no supported way ([Apple forums](https://developer.apple.com/forums/thread/762073); search summary only, I could not open it).
- **Reported:** a plain `https` link opened from another app lands in Safari, not in the Home Screen app. A WebKit bug report from the iOS 17.4 beta says web apps began opening in a browser tab ([WebKit 268643](https://bugs.webkit.org/show_bug.cgi?id=268643)). Not confirmed for iOS 27.
- **Judgement:** do not build a flow that needs the Shortcut to open Chronos. Make the Shortcut complete on its own with a notification ("Saved to Chronos"), and let the app show the new Resource the next time it is open. If `webapp://` works on the owner's iPhone it can be an optional last step ("Open Chronos"), never a requirement.

### What does a paste button need?

- **Documented:** Safari has no clipboard permission. `navigator.clipboard.readText()` must run inside a user gesture, or it rejects at once, and the user then taps the native "Paste" callout that appears ([WebKit: Async Clipboard API](https://webkit.org/?p=10855)). A WebKit bug thread notes the read can be rejected when too much time passes after the touch.
- **Observed:** in Brave 159 the Clipboard API (`readText`, `read`) exists. Chromium asks for a clipboard permission on desktop; a `paste` event on a focused field needs none. That last part is judgement from Chromium's model: I did not run the prompt.
- **Judgement:** the paste button needs, in order: (1) a plain text field that takes the system long-press Paste and the `paste` event, which always works; (2) an optional "Paste" button that calls `readText()` straight from its click handler and expects the callout; (3) a rule that finds the first `https` URL in the text; (4) `navigator.clipboard.read()` for an image, tried second. Whether the Home Screen app behaves like Safari is a device test.

### The iPhone's own text recognition

- **Documented:** Apple's iOS and iPadOS 26 feature-availability page lists Czech under Live Text, next to English, German, Polish and others ([Apple: feature availability](https://www.apple.com/ios/feature-availability/)). A Slovak report says Czech arrived with iOS 26 ([touchit.sk](https://touchit.sk/fotoaparat-v-iphone-sa-naucil-po-cesky/751289)). I did not find the iOS 27 page, so I assume no regression.
- **Reported:** Shortcuts has an "Extract Text from Image" action built on Live Text, so a shortcut can read the text of a photo before upload ([Matthew Cassinelli](https://matthewcassinelli.com/actions/extract-text-from-image/)). I did not find Apple's guide page for it.
- **Observed:** Brave 159 has no `TextDetector` (`typeof window.TextDetector` was `undefined`), and I found no Safari page-level text recognition API, so a PWA cannot call the phone's recognition itself.
- **Judgement:** on the iPhone the Shortcut can add recognised text to a photo capture, which keeps the work off the server. It does not cover PDFs, and Windows has nothing similar, so server OCR is still needed if OCR is kept at all.

## 2. Brave on Windows: `share_target`, `file_handlers`, `launch_handler`

[How do large Offline copies work in a PWA?](https://github.com/MatyasMayer/Chronos/issues/28) found that Brave lacks some Chromium features, so none of this is assumed from Chrome's support tables. Brave is not a column in the compatibility data, and none of these three features is mentioned in Brave's list of deviations from Chromium ([Brave wiki](https://github.com/brave/brave-browser/wiki/Deviations-from-Chromium-(features-we-disable-or-remove))).

**What I ran (Observed).** I served a manifest with a `share_target` (POST, multipart, with a `files` entry), `file_handlers` (PDF, PNG, JPG), `launch_handler` (`navigate-existing`), `protocol_handlers` and `shortcuts`, plus a service worker and two real icons, to Brave 159 in a throwaway headless profile, and asked the browser about it.

- The manifest produced **no parse errors**, and Chromium's installability check returned **no errors** (the same page with a 1-pixel icon failed with "no acceptable icon", so the check is live).
- `window.launchQueue` and `LaunchParams` **exist**. `navigator.share` and `navigator.canShare` exist. `showOpenFilePicker` is `undefined`, which matches the earlier finding.
- I did **not** install the app: installing registers file types in the Windows registry and writes Start menu entries, which is a system change. So I could not see Brave register, show or launch anything. Every "works when installed" below is therefore documented or source-reading, not observed.

### `share_target`: no, treat as unavailable on Windows

- **Documented:** `share_target` is Chrome 89 and later on desktop, Chrome 76 on Android, and an app must be installed ([BCD share_target](https://github.com/mdn/browser-compat-data/blob/main/manifests/webapp/share_target.json), [Chrome docs](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)). Chrome's page names "desktop" but no operating system.
- **Documented:** Microsoft's PWA guide says an installed PWA is listed in the Windows Share dialog through `share_target` ([Microsoft Edge docs](https://learn.microsoft.com/microsoft-edge/progressive-web-apps/how-to/share)). That page is for Edge. Edge is the browser Microsoft ships with its own Windows integration.
- **Source:** Chromium's Windows OS-integration folder has registration code for file handlers, protocol handlers, run on login, shortcuts, the shortcuts menu and uninstall from Windows settings, and **nothing for share targets** (file list read on 2026-12-23 at [`os_integration`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/web_applications/os_integration/)). Chromium's own [Windows PWA integration note](https://chromium.googlesource.com/chromium/src/+/main/docs/windows_pwa_integration.md) lists shortcuts, file handling and launchers, and no share target. A GitHub code search for `share_target` in Chromium's `web_applications` folder found it only in install-info, database and ChromeOS app-service files.
- **Source:** a code search of brave-core found no `share_target`, `launch_handler` or file-handler patches. Absence of evidence.
- **Judgement:** Brave on Windows will not show Chronos in the Windows Share dialog. Only Edge might. Do not design a Windows capture route around it. This needs one device check (list at the end), because the cost of being wrong is only a missed bonus.

### `file_handlers`: probably, as a minor extra

- **Documented:** Chrome 102 and later. On Windows the browser registers an installed PWA as a handler for the manifest's extensions in the registry, with a per-app launcher, and the app then appears in "Open with" ([Chromium Windows PWA integration](https://chromium.googlesource.com/chromium/src/+/main/docs/windows_pwa_integration.md), [BCD file_handlers](https://github.com/mdn/browser-compat-data/blob/main/manifests/webapp/file_handlers.json)).
- **Observed:** Brave 159 accepted the manifest member and exposes `launchQueue`.
- **Reported (weak):** brave-core's browser-test filter switches off `WebAppFileHandlingBrowserTest.*`, in a block of unrelated disabled tests with no reason given ([filter](https://github.com/brave/brave-core/blob/master/test/filters/browser_tests.filter)). It may only mean the test does not run in Brave's setup.
- **Open:** Brave turns the local file pickers off. Files opened through `launchQueue` arrive as `FileSystemFileHandle` objects, and I do not know whether `getFile()` works on them in Brave. That decides whether "Open with Chronos" can read the file at all.
- **Judgement:** "right-click a PDF, Open with Chronos, pick a Subject" would be a pleasant capture route, but Windows only makes Chronos the default if the owner chooses it, and drag and drop onto the open app already covers the case. Treat it as a later extra after a device check.

### `launch_handler`: accepted; only useful with the above

- **Documented:** Chrome 110 and later ([BCD launch_handler](https://github.com/mdn/browser-compat-data/blob/main/manifests/webapp/launch_handler.json)). `navigate-existing` sends a launch to the already open window, so a second file opened from Explorer does not start a second Chronos window.
- **Observed:** the manifest member parsed without error in Brave 159.
- **Judgement:** add it with `file_handlers` or `protocol_handlers`, or not at all.

### What does work in Brave today

- **Tested earlier:** drag and drop with `dataTransfer.files` and a button with `input type="file"` work in Brave; `getAsFileSystemHandle()` is missing ([earlier finding](https://github.com/MatyasMayer/Chronos/blob/research/large-offline-copies/research/large-offline-copies.md)).
- **Judgement:** dragging a link from the address bar or a page onto the open app gives a URL in `dataTransfer` (standard behaviour; I did not run it here). A paste field and a Capture extension (next section) cover the rest.

## 3. Login-walled pages: SingleFile, a bookmarklet, or an own extension

### Can the SingleFile extension upload to a custom endpoint with a token, and in which format?

**Yes (Observed, and Documented from source).**

- **Documented:** SingleFile has a destination "upload to a REST Form API" with four settings: URL, authorization token, "archive data field name" and "archive URL field name" ([English strings](https://github.com/gildas-lormeau/SingleFile/blob/master/_locales/en/messages.json), [client code](https://github.com/gildas-lormeau/SingleFile/blob/master/src/lib/rest-form-api/index.js)). The code sends a POST with `Authorization: Bearer` plus the token and `Accept: application/json`, a `FormData` body with the file under the chosen field name and the page address under the other, and counts only `200`, `201` or `202` as success. It then calls `response.json()`, so a success with an empty body would still be reported as an error (Judgement from reading the code). The extension holds the `all_urls` permission, so its background request does not depend on CORS headers.
- **Observed:** I loaded the SingleFile MV3 build from its repository (version 1.48.0) as an unpacked extension in a throwaway Brave 159 profile, pointed its default profile at a local server (`saveToRestFormApi`, token `TESTTOKEN123`, field names `file` and `url`), and let its auto-save fire on a page that returns "PLEASE LOG IN" unless a session cookie is present. I logged in first, then opened the protected page. The server received:
  - `POST /api/capture` with `Authorization: Bearer TESTTOKEN123`, `Accept: application/json`, `Content-Type: multipart/form-data` and an `Origin` of the extension;
  - a part `file` named `Secret Moodle page (12_23_2026 10:31:08 AM).html` with `Content-Type: text/html`, holding one HTML document. It began with a comment naming the page URL and save time, and it contained the logged-in text ("Přednáška 4: Grafy", "Only logged-in students see this") and not the login prompt;
  - a part `url` holding the page address;
  - and my `201` reply with a small JSON body was accepted.
- **Observed sizes:** the tiny test page was about 1 KB. The Czech Wikipedia article "Teorie grafů" came to 352 KB as one HTML file with images inlined. A Moodle page with many images could be several MB (Judgement, not measured).
- **Not observed:** a manual click on the toolbar button (headless cannot click it). The auto-save path calls the same upload function. Auto-save also uploaded the login page, because I had switched on "all tabs", which a real setup should not do.
- **Format:** the default is **one self-contained HTML file** (images and styles inlined, scripts removed). SingleFile can also write a self-extracting ZIP (smaller, opens as HTML), MHTML or an HTML folder ([README table](https://github.com/gildas-lormeau/SingleFile/blob/master/README.MD)). The README adds that the text of a self-extracting ZIP can be indexed only if an option is enabled. For Chronos, plain HTML is the easiest to store as the snapshot of a link Resource, to search and to show, and the server can run Readability on it.
- **Judgement:** one endpoint can serve both SingleFile and the iPhone Shortcut: a multipart POST, a Bearer token, an optional `file` part, a `url` part, and a JSON `201` reply with the new Resource's id. Send CORS headers on it anyway (`Authorization`, `Accept` and `Content-Type` allowed, any origin, since it uses a token and no cookies) as cheap insurance for the Safari build and for a bookmarklet.

### Does it work in Brave, and on the iPhone?

- **Documented:** the README lists Brave and Safari on macOS and iOS ([README](https://github.com/gildas-lormeau/SingleFile)). Brave installs Chrome Web Store extensions: its wiki says it does not proxy them, since the user chooses to install them.
- **Observed:** the extension loaded and ran in Brave 159 (above).
- **Documented:** "SingleFile for Safari" is free, needs iOS 15 or later, and was at version 1.48.0 in the App Store on 2026-12-23 ([App Store](https://apps.apple.com/us/app/singlefile-for-safari/id6444322545)). Its source repository contains the same REST Form API code and options ([Safari extension source](https://github.com/gildas-lormeau/SingleFile-Safari-Extension)).
- **Open:** I did not run it on an iPhone. Safari extensions need per-site permission, so the first save on a new site may ask. It runs in Safari, not in the Home Screen app. A user review says saved pages vanished after weeks, which concerns local saving and not upload.
- **Judgement:** on the iPhone, SingleFile for Safari is the candidate for login-walled pages (Moodle in Safari), with the Shortcut action "Run JavaScript on Web Page" as a fallback that sends raw HTML. Test it before promising it.

### Is a bookmarklet or a small own extension a better fit?

- **Bookmarklet (Judgement; not tested, as headless cannot click a bookmark).** It runs inside the page and sees the same logged-in DOM. But a page's Content-Security-Policy can block its `fetch` to Chronos (`connect-src`), the token sits in the bookmark and runs inside a page that may be hostile, and it cannot inline images and styles as SingleFile does, so it would send only the URL, title and selection. It also needs CORS on the API. It is the weakest of the three.
- **Own extension (Judgement).** A small Manifest V3 extension with an action button could read the tab's URL, title and selection and POST them with the token from extension storage, with a host permission for the Chronos origin so neither CORS nor page CSP gets in the way. That is roughly a hundred lines. It would add a link-only Resource without a snapshot, which SingleFile does not do. It has to be loaded unpacked or published; unpacked needs developer mode.
- **Judgement:** SingleFile already does the one thing the owner cannot get elsewhere, a snapshot of a page behind a login. For a plain link, pasting the address into Chronos or dragging it in is enough. So v1 needs **no own extension and no bookmarklet**. Build an own extension only if the SingleFile output proves too heavy or too noisy.

## 4. Email-in

Hosting is not decided yet ([Where do data and files live?](https://github.com/MatyasMayer/Chronos/issues/18) and [Which hosts and backups fit Chronos after graduation?](https://github.com/MatyasMayer/Chronos/issues/57)), and [What's in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10) says hosting must not rely on student-only benefits. So the cost below is stated per route.

### What a self-hosted instance would need

Two routes exist.

1. **Forward through Cloudflare Email Routing and an Email Worker.**
   - **Documented:** an Email Worker exports an `email()` handler and receives `from`, `to`, `headers` and `raw`, a single-use stream of the MIME message ([Email Workers](https://developers.cloudflare.com/email-routing/email-workers/)). Inbound messages over **25 MiB** are rejected, there are 200 routing rules per domain, and on the Workers Free plan an inbound handler can fail with `EXCEEDED_CPU` if it uses too much CPU or memory ([limits](https://developers.cloudflare.com/email-routing/limits/)).
   - **Judgement:** keep the Worker tiny. It should only `POST` the raw message to a Chronos endpoint with the capture token, and let the Node server parse it, so parsing never hits the Worker CPU cap. This needs a domain whose DNS is on Cloudflare (judgement from how Email Routing works; the pages I read did not state it) and works for any host that can receive an HTTPS request.
   - **Cost:** the domain (about 10 EUR a year, Judgement) and nothing else at this volume. The mail path then depends on Cloudflare.
2. **Run an SMTP receiver in the Chronos process.**
   - **Judgement:** it needs a public IP with inbound TCP 25 open, an MX record, a TLS certificate for STARTTLS, a parser such as `mailparser` behind an SMTP server library, and a plan for spam and bounces. A PC behind a home connection usually cannot receive on port 25, and a tunnel carries HTTP, not mail.
   - **Documented:** Oracle blocks outbound port 25 for tenancies created after June 2021 ([Oracle release note](https://docs.oracle.com/en-us/iaas/releasenotes/changes/f7e95770-9844-43db-916c-6ccbaf2cfe24)). Only outbound is named, and a receiver sends nothing, but I did not check inbound.
3. **Poll a mailbox.** Judgement, not researched in depth: a dedicated mailbox read over IMAP needs no inbound port and no domain, only a mailbox with an app password or OAuth. It works anywhere, at the price of delay and a credential on the server.

### What the server would do with a message

Subject becomes the title; the first `https` link in the body becomes a link Resource; files in the message become file Resources; everything lands in an Inbox (proposed term, below) until the owner files it under a Subject. Guards: a secret local part in the address, a sender allow-list, the 25 MiB cap and the same capture token or a separate email secret.

### Judgement

Email-in is a real route only for "a teacher mailed me a PDF" and "forward this Moodle notice", which the iPhone Shortcut covers for files opened from Mail and which Windows covers by saving the file and dropping it on Chronos. It adds a domain, a third-party or an open port, and abuse handling. Leave it out of v1 and keep the capture endpoint general enough that an Email Worker can call it later.

## 5. OCR

### Method (Observed)

- `tesseract.js` 7.0.0 in Node 26 (WASM, no native binary), default language data fetched on first use (about 4.3 MB for Czech and 5.2 MB for English), LSTM engine, one worker.
- Six slide images rendered by Chrome from HTML with Czech and English text: four at 1280 by 720 PNG (title, bullets, a dense Czech slide with a pangram of diacritics, an English slide), one mixed Czech and English slide, and one rotated by 2 degrees, blurred, lowered in contrast and saved as a 1000 by 560 JPEG at quality 55 to stand in for a phone photo. I also rendered one dense A4 page at 300 dpi (2480 by 3508, 11 pt Times, about 460 words).
- Quality is compared against the source text (character errors by Levenshtein distance, and words missing). Speed is wall time per `recognize` call after the worker started. Memory is the peak resident set of the whole Node process, sampled every 50 ms, so it includes the worker.
- Machine: Intel i3-12100F, 16 GB RAM. This is a faster core than a free-tier cloud ARM core, which I could not test.

### Results (Observed)

| Language data | Images | Character errors | Words missing | Diacritics lost |
| --- | --- | --- | --- | --- |
| `ces+eng` | 6 slides | **0.3%** | 3 of 188 (1.6%) | 0 of 95 |
| `ces` only | 6 slides | 0.5% | 5 of 188 (2.7%) | 0 of 95 |
| `eng` only | 6 slides | **7.8%** | 60 of 188 (31.9%) | 79 of 95 |
| `ces+eng` | dense A4, 300 dpi | 0.2% | 7 of 459 (1.5%) | 7 of 309 miscounted |

- **Czech needs Czech data.** English-only data drops most diacritics (79 of 95) and turns the dense Czech slide into 14.6% character errors. `ces+eng` handled the mixed slide and the English slide without loss, so load both languages every time.
- **Errors left:** "queue" read as "gueue" (small `q`), "requires" as "reguires" with Czech-only data, a capital V in "váhy" on the blurred photo, and minus signs read as dashes. No crash, no exception, no empty result in any run.
- **Speed (`ces+eng`):** 0.38 to 0.89 s per slide image, 0.39 s for the blurred 1000 by 560 JPEG, 6.5 s for the dense A4 page. The first worker start took 1.1 s including the language data fetch, and later starts 0.15 to 0.35 s.
- **Memory:** peak 171 MB for the slide set and 230 MB for the A4 page (whole process).
- **Scanned PDF, end to end:** I printed the six slides into an image-only PDF and ran `unpdf` (pdf.js) with `@napi-rs/canvas` at scale 2, then OCR. `extractText` returned 0 characters, which is the check for "no text layer". Rendering took 90 to 140 ms per page (1 s for the first), OCR 0.44 to 0.73 s per page, 4.7 s in total for six pages, peak 229 MB. The first line of every page was read correctly.
- **Not measured:** real scans and phone photos (skew, shadows, noise, two columns, tables, formulas, handwriting), an ARM server, several workers at once, and other engines (the native Tesseract binary, OCRmyPDF, PaddleOCR). The numbers are clean-render best cases.

### Does the iPhone's own recognition make it unnecessary?

No, only for part of the use (see section 1). It can read photos on the phone in a Shortcut, but it cannot read a PDF a Resource already holds, nothing on Windows exposes it to the web, and the app cannot call it. Server OCR stays the only route that covers scanned PDFs and slide images from any device.

### Judgement

- OCR is cheap enough for a one-user server: one background job at a time, about a second per slide, a few seconds per dense page, under 300 MB. A 40-slide scanned deck would take roughly half a minute on this CPU; an ARM core could take two to three times as long (guess).
- Run it only when a PDF has no text layer, store the result per page with the existing per-page text index, and mark the Resource "text recognised" so a wrong word is not trusted as typed text.
- It is a Cut 4 extra, as [What's in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10) already says, and the first thing to cut if the cut runs long.

## Recommended route per device

### iPhone (Home Screen app, iOS 27)

| Capturing | Route | Why |
| --- | --- | --- |
| A link, text, a photo or a small file from any app | A Shortcut "Add to Chronos" in the share sheet: Form POST to the capture endpoint with a Bearer token, then a notification with the server answer | Documented building blocks; the only share-sheet entry available without a native wrapper (ADR-0001) |
| A large file (big PDF, video) | The app file picker with the resumable upload | Share-sheet runs have limited memory and Apple publishes no size ceiling |
| A link or text already on the clipboard | The Add sheet text field, plus an optional Paste button | Works with the native Paste callout; no extra permission |
| A page behind a login (Moodle) | SingleFile for Safari with the REST Form API, if the device test passes; otherwise the Shortcut action "Run JavaScript on Web Page" (raw HTML), otherwise save a PDF and pick it | Runs in the logged-in Safari tab |
| Text on a photo | Optional: "Extract Text from Image" inside the Shortcut; the server OCR for PDFs | Czech is on the Apple Live Text list from iOS 26 |

Do not depend on: `share_target` (unsupported on iOS), a Shortcut opening the Home Screen app, or email-in.

### Windows (Brave)

| Capturing | Route | Why |
| --- | --- | --- |
| A file | Drag and drop onto the open app, or the file button | Tested in Brave earlier. Later extra: `file_handlers` ("Open with Chronos") after a device check |
| A link or text | The Add sheet text field (Ctrl+V), or dragging the link in | No permission needed |
| A page behind a login (Moodle) | The SingleFile extension with the REST Form API and the capture token | Observed end to end in Brave 159 |
| Scanned PDF or slide images | Server OCR (`ces+eng`) | Nothing in the browser covers it |

Do not depend on: `share_target` (no Windows registration in Chromium), a bookmarklet, or an own extension in v1.

## Proposed conclusions

Each is a proposal for the owner. None is written into the glossary, ADRs or spec by this branch.

**ADR**

1. **Capture goes through one token-authenticated endpoint.** A multipart `POST` with `Authorization: Bearer`, a `url` field, an optional `file` field and a JSON `201` reply. The iPhone Shortcut, SingleFile on both platforms and a later email forwarder all call it. The token is capture-only (it can add, not read or delete), per device and revocable, and separate from the login session. This refines ADR-0001: its accepted gap "no share-sheet capture" is partly closed by a Shortcut with no native wrapper, so the PWA-only decision stands.
2. **No capture route depends on `share_target`, `file_handlers` or an open-app handoff.** The iPhone has no `share_target`, Chromium on Windows has no share registration for it, and a Shortcut cannot reliably open the Home Screen app. Every route must finish on its own and show its result where it ran.
3. **OCR is server-side and optional.** `tesseract.js` with `ces+eng`, one background job at a time, only for PDFs with no text layer, in Cut 4.
4. **Email-in is out of v1.** If it returns, it is a Cloudflare Email Worker or an IMAP poll that calls the capture endpoint.

**Glossary term**

5. **Capture:** adding a link or file to Chronos from outside the app, through a Shortcut or an extension, or by paste. It is not an Import (an Import is a standing connection to a source).
6. **Inbox:** where a captured Resource waits until it is filed under a Subject, if the owner wants Resources without a Subject. Needs the owner to answer first: the glossary says a Resource is "kept with a Subject".
7. **Snapshot:** the glossary entry for Resource says "a saved snapshot" without defining it. Define it as the self-contained copy of a link webpage, taken by the server or uploaded from the owner own logged-in browser.

**Spec change**

8. **Capture endpoint contract:** fields, a Chronos size limit with a plain error message, CORS for the token routes, and the rule that a repeated `url` adds the snapshot to the existing link Resource instead of making a second one.
9. **iPhone Shortcut:** accepted types (Safari webpages, URLs, Images, Files, PDFs, Text), the Form POST, a notification with the result, "Continue Shortcut in App" for large input, and server address and token as import questions.
10. **Windows capture:** SingleFile settings (URL, token, field names `file` and `url`, plain HTML), drag and drop, and the paste field. `file_handlers` and `launch_handler` only as a later extra.
11. **Add sheet paste behaviour:** text field first, optional Paste button calling `readText()` from the click, first `https` link extracted, image paste second.
12. **OCR behaviour:** when it runs, per-page storage in the existing text index, a "text recognised" mark, and the languages always loaded together.
13. **Settings:** a "Capture tokens" screen to create, name and revoke tokens and see when each was last used.

## Short device-test list

**iPhone 14, iOS 27, Home Screen app**

1. Build the Shortcut (Form POST with a Bearer header) and run it from the share sheet in Safari, Files and Photos. Does the request arrive, are the fields right, does a notification show the server answer?
2. Send a 1 MB, 20 MB and 100 MB PDF through the share sheet, with and without "Continue Shortcut in App". Where does it quit, and what does the user see?
3. Run it with no signal. What error shows?
4. "Open URLs" with the app `https` address and with a `webapp://` address, on 27.x. Does either open the Home Screen app, and on which page?
5. In the Home Screen app: `readText()` from a button (does the callout appear, does the text arrive?), `clipboard.read()` for an image, and long-press Paste into the text field.
6. SingleFile for Safari with the REST Form API against a test endpoint, on a logged-in page: does the upload arrive, and which permission prompts appear?
7. "Extract Text from Image" on a photo of a Czech slide: are the diacritics right?

**Windows, Brave (installed app)**

1. Install the PWA. Does "Open with" list it for `.pdf` once the manifest declares it, and does `launchQueue` hand over a handle whose `getFile()` works with Brave file pickers off?
2. Does Chronos appear in the Windows Share dialog? (Expected: no.)
3. SingleFile on a real Moodle page behind the CTU login, set to the REST Form API: size, time, and whether the page content is complete.
4. `readText()` from a button: is a permission prompt shown, and is the answer remembered?
5. On a second launch from Explorer, does `navigate-existing` reuse the open window?

## What stays unverified

- Everything on the iPhone: I had no device. The Shortcut behaviour, size ceiling, memory kill, `webapp://`, the paste callout in the Home Screen app, SingleFile for Safari and Live Text for Czech on iOS 27 are documented or reported only.
- Brave on Windows as an installed app: no registry or Share dialog test was made, because it would change system settings. That `share_target` is unavailable is read from source, not seen.
- SingleFile: tested from its repository build in a throwaway headless profile with auto-save, not the Web Store build with a manual click, and not on a real Moodle page.
- Bookmarklet and CSP behaviour: reasoned, not run.
- OCR: clean rendered text only, one run per setting, one desktop CPU, no ARM, no real scans or phone photos, no other engines.
- Email-in: nothing was run. Prices and the need for a Cloudflare-hosted domain are general knowledge plus the Cloudflare limits page.
- Several Apple and forum pages could not be opened directly and reached me through search summaries; they are marked in the text.
- The Apple pages I read describe the shipped Shortcuts guide, not a release note for iOS 27.2 or 27.3, so a recent change to "Get Contents of URL" would not show up here.
