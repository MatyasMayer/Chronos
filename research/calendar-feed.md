# How do iPhone Calendar and Google Calendar treat a subscribed feed?

Research for [How do iPhone Calendar and Google Calendar treat a subscribed feed?](https://github.com/MatyasMayer/Chronos/issues/55), which feeds [What does the calendar feed include?](https://github.com/MatyasMayer/Chronos/issues/24). Written 2026-12-23. Context: [What's in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10) puts the Feed in Cut 2, one-way, with Google Calendar the likely place the owner views it; [What do the CTU imports cover?](https://github.com/MatyasMayer/Chronos/issues/19) reserves "Feed" for the outgoing calendar feed.

## How to read this

No Apple or Google page I could read documents most of the behaviour asked about, and I had no iPhone (iOS 27) or Google account to test on. Every claim carries one label:

- **[Observed]**: I ran it. Library output, inspected in this session (Node 26.13.1, npm 11.20.0, packages installed in a temp directory outside the repo).
- **[Documented]**: a vendor page or an RFC says it. Linked.
- **[Reported]**: a forum post, bug report or third-party guide says it. Linked, not verified, often old. Treat as a hypothesis.
- **[Judgement]**: my inference or recommendation.
- **[Unverified]**: nothing found; goes on the device-test list at the end.

Search and fetch tools were the only way to reach forums. Some pages (Apple developer forums, Google Help community threads) blocked or truncated the fetch, so a few [Reported] items rest on a search snippet rather than a full read. Those are marked "snippet only".

## Short answer

- Send Tasks as events. Google Calendar does not show VTODO from a feed ([Reported]), and nothing I found shows iPhone Calendar showing it either ([Unverified]). All-day for a date-only due date is the safest shape; a timed Task needs a device test.
- Do not rely on refresh hints. Google refreshes on its own schedule (hours, [Reported] 12 to 24) with no manual refresh. iPhone refresh is the user setting, not the feed. No source shows either client honouring `REFRESH-INTERVAL` or `X-PUBLISHED-TTL`. Emit them anyway, plus `ETag` and `Last-Modified`, and log request headers to learn what each client does.
- Do not rely on `VALARM`. Google drops it from URL subscriptions ([Reported]); Apple keeps it ([Reported]). Chronos reminders are Web Push (ADR-0001 consequences), so leave `VALARM` out and avoid double alerts.
- Rotation cannot be made clean. iOS keeps polling a URL that answers 404 or 410 ([Reported], two forum threads, no Apple reply). Every rotation means re-subscribing on every client. Plan the old link to answer with something useful, and watch its hits.
- The library to use is `ical-generator` (MIT), with `@touch4it/ical-timezones` for `VTIMEZONE`. It was the only one of three candidates that produced correct time zones, a repeating Event with an exception, and a zero-length Task without manual work.

## 1. Tasks (`VTODO`) and how a due Task should read

- **Google Calendar.** [Documented, weak] Google help describes the iCalendar file it accepts only in terms of `VEVENT` ([Import events to Google Calendar](https://support.google.com/calendar/answer/37118)). [Reported] Google Calendar has no to-do list and ignores `VTODO` when importing ([Google Tasks Backup group](https://groups.google.com/g/tasks-backup/c/YVUSYThNtl8), snippet only; Google Tasks is not reachable through CalDAV per [Mozilla bug 1861852](https://bugzilla.mozilla.org/show_bug.cgi?id=1861852)). Conclusion: a due Task must be an event for Google.
- **iPhone Calendar.** [Unverified] I found nothing that says subscribed `VTODO` shows, or does not show, in Calendar or Reminders. The only `VTODO` material found concerns CalDAV Reminders, not subscriptions. Device test.
- **Which shape reads best (zero-length, short, all-day).** No source answers it. [Judgement] An all-day entry is the only shape that does not invent a time, sits in the all-day strip of every view in both apps, and cannot be clipped. A zero-length timed entry is legal if the end is omitted ([Documented]: RFC 5545 section 3.8.2.2 requires `DTEND` to be later than `DTSTART`, so equal values are invalid; `ical-generator` emits equal values if given an end, [Observed]; omit the end and it emits none, [Observed]) but how each app draws a zero-length block is [Unverified]. A short block (for example 15 minutes ending at the due time) is the fallback if zero-length renders as a hairline. Device test with all three side by side.
- **Chronos fit.** A Task has an optional due date and need not belong to a Subject (glossary). A Task with no due date has nothing to place on a calendar: leave it out of the Feed. [Judgement]

## 2. Refresh: how often, and which hints are honoured

| | Google Calendar | iPhone Calendar |
| --- | --- | --- |
| Interval | [Reported] hours, most often cited "up to 12 hours" or 12 to 24 ([Cheqroom](https://knowledge.cheqroom.com/helpcenter/how-often-does-google-update-its-calendar-feeds), [Timetastic](https://help.timetastic.co.uk/en/articles/13193436-google-calendar-not-updating), [nocal](https://nocal.app/help/ics-and-subscriptions/why-subscribed-calendars-dont-update-instantly)); Timetastic reports up to 48 hours in bad cases. [Unverified] I could not find the sentence on a Google Help page that these guides attribute it to. | [Reported] set by the user, not the feed: macOS 5 minutes to weekly per calendar; iPhone follows Fetch New Data (Settings, Calendar, Accounts) and "subscriptions use fetch, not push" ([nocal](https://nocal.app/help/ics-and-subscriptions/why-subscribed-calendars-dont-update-instantly)). One developer sees a 15-minute refresh on an "On My iPhone" subscription ([Apple forums, April 2025](https://developer.apple.com/forums/thread/782342)). |
| Manual refresh | [Reported] none; re-adding the calendar or changing the URL (`?v=2`, `#2`) forces a fetch ([Google Help community, snippet only](https://support.google.com/calendar/thread/254277846/in-which-intervals-does-googe-synchronize-external-calendars?hl=en)) | [Reported] pull to refresh in Calendar; View, Refresh Calendars on macOS |
| `REFRESH-INTERVAL`, `X-PUBLISHED-TTL` | [Unverified] no evidence for or against | [Unverified] no evidence for or against. One 2016 Apple Discussions post says macOS Server clients take their interval from `X-PUBLISHED-TTL`, which says nothing about iOS. |
| `ETag`, `Last-Modified` | [Unverified] what Google sends. A Debian bug I first took as evidence turned out to be about Google serving its own feed, not Google fetching ours, so it is not evidence. | [Unverified] |

What the standards say:

- [Documented] RFC 7986 section 5.7: `REFRESH-INTERVAL` "gives a suggested minimum polling interval" and calendar user agents SHOULD use it to limit polling ([RFC 7986](https://www.rfc-editor.org/rfc/rfc7986.html)). `X-PUBLISHED-TTL` is Microsoft-originated ([MS-OXCICAL](https://msdn.microsoft.com/en-us/library/1fc7b244-ecd1-4d28-ac0c-2bb4df855a1f)).
- [Documented] The IETF subscription draft describes today as "the usual HTTP polling of cached resources using Etags or Last-Modified" ([draft-ietf-calext-subscription-upgrade-05](https://datatracker.ietf.org/doc/html/draft-ietf-calext-subscription-upgrade-05), expired as -05, later revisions exist). It is a description, not a promise any client conditional-GETs.
- [Reported] Thunderbird ignores both properties and polls on its own timer ([Mozilla bug 735147](https://bugzilla.mozilla.org/show_bug.cgi?id=735147)). Another client, so only a hint that hints are often ignored.

[Judgement] Design for slow, user-controlled refresh and cheap requests:

- Emit `REFRESH-INTERVAL;VALUE=DURATION:PT1H` and `X-PUBLISHED-TTL:PT1H` (one library option writes both, [Observed]). Cost nothing; may help a client.
- Serve `ETag` (hash of the body) and `Last-Modified`, answer `304`. A 15-minute poll from a phone is then a tiny request. Make the body deterministic: set `DTSTAMP` from the item update time, not "now" (`ical-generator` defaults to "now", [Observed], which would change every byte on every request and defeat `ETag`).
- Log `User-Agent`, source IP, `If-None-Match` and `If-Modified-Since` for the first weeks. This answers the unverified cells for free.
- Tell the owner in Settings that Google can lag by half a day and cannot be forced. Do not promise live updates.

## 3. Properties: what each client keeps or drops

| Property | Google Calendar | iPhone Calendar |
| --- | --- | --- |
| `VALARM` | [Reported] dropped on URL subscription, kept on file import ([Google Help community thread](https://support.google.com/calendar/thread/9627602?hl=en), snippet only; Google can store only `DISPLAY` and `EMAIL` alarms, also reported) | [Reported] kept after subscribing (same thread). Another Apple Communities post says a refresh clears alarms the user added locally. [Unverified] whether a feed alarm fires on iOS 27. |
| `COLOR` (RFC 7986, a CSS3 colour name) | [Unverified] | [Unverified]. Apple has its own `X-APPLE-CALENDAR-COLOR`; I found no first-hand source on whether iOS reads it from a subscription. |
| `URL` | [Unverified] | [Unverified] |
| `STATUS:CANCELLED` | [Unverified]; no source shows hide, strike-through or ignore | [Reported] iOS draws the entry struck through with colour removed ([GNOME Calendar issue 622](https://gitlab.gnome.org/GNOME/gnome-calendar/-/issues/622), snippet only) |
| `CATEGORIES` | [Unverified]; Google has no category filter, so likely dropped | [Unverified] |
| `LOCATION`, `DESCRIPTION`, `SUMMARY` | [Unverified] here, but core fields every client shows | same |

[Documented] RFC 7986 allows `COLOR` once per calendar and in `VEVENT`, `VTODO`, `VJOURNAL`, and defines the value as a CSS3 colour name ([section 5.9](https://www.rfc-editor.org/rfc/rfc7986.html)), not a hex code.

[Observed] `ical-generator` 11.1.5 wrote an event `color` option as nothing in my test (tried `#f5c400` and `gold`), and wrote a calendar-level extra property after the last `VEVENT` (see section 6), so extra properties need checking in output.

[Judgement] Consequences for Chronos:

- Do not depend on any property beyond `UID`, `SUMMARY`, `DTSTART`, `DTEND` or `DURATION`, `RRULE`, `EXDATE`, `RECURRENCE-ID`, `LOCATION`, `DESCRIPTION`. Everything else is garnish.
- No `VALARM` (see short answer).
- An Event cancelled by an Import (glossary: Cancelled; ADR-0004 keeps it, marks it Cancelled, sends no reminders) can go into the Feed as `STATUS:CANCELLED`, but until Google is tested it may show as a normal entry. The safe default is to leave Cancelled and soft-deleted items out of the Feed.
- Colour and filtering by Subject cannot ride on `COLOR` or `CATEGORIES`. If the owner wants separate colours, that is a separate feed (section 7).

## 4. Time zones, repeating Events with exceptions, a missing past Event

**Time zones.**

- [Documented] RFC 5545: a `DTSTART` with a `TZID` needs a matching `VTIMEZONE` in the same file ([section 3.2.19](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.2.19): "An individual VTIMEZONE calendar component MUST be specified for each unique TZID parameter value").
- [Reported] Google and Apple cope with a bare IANA name such as `Europe/Prague` and no `VTIMEZONE`; Outlook does not ([Discourse report](https://meta.discourse.org/t/calendar-ics-file-missing-timezone-info/309163), [GNOME Calendar issue 516](https://gitlab.gnome.org/GNOME/gnome-calendar/-/issues/516)). Not first-hand for iOS 27.
- [Observed] `ical-generator` writes `TZID=Europe/Prague` per property when an Event has a time zone, and writes no `VTIMEZONE` unless told how (plain mode). With `@touch4it/ical-timezones` as the generator it emitted a correct `VTIMEZONE` (`DAYLIGHT` from the last Sunday of March, `STANDARD` from the last Sunday of October, offsets +0100/+0200). The rule is the post-1996 EU rule; fine for dates from 2027.
- [Observed, a trap] With a calendar time zone set, an Event given no per-event time zone is written as floating local time (`DTSTART:20270307T110000`, no `Z`, no `TZID`). Always give every Event a zone, or write UTC.
- [Judgement] Write timed entries with `TZID` plus `VTIMEZONE`, one per zone actually used. Do not use UTC for a repeating Event: the same 09:15 local class is 08:15Z in winter and 07:15Z in summer, so a UTC `RRULE` drifts one hour at the clock change.

**Repeating Events with exceptions.**

- [Observed] I generated a weekly Event (starting 2027-03-22 09:15 Europe/Prague, four occurrences) with one `EXDATE` (2027-03-29, the day after the clock change) and one moved occurrence via `RECURRENCE-ID` (2027-04-05, moved to 11:15), and expanded the result with `ical.js` 2.2.1 after registering the file `VTIMEZONE`. `ical-generator` plus the zone generator gave 03-22 09:15, 04-05 11:15 (moved), 04-12 09:15, with 03-29 correctly absent. The wall clock stayed 09:15 across the switch.
- [Documented] `EXDATE` and `RECURRENCE-ID` are core RFC 5545 (section 3.8.5). [Unverified] how each app renders a moved instance; common clients do, but I found no test of Google or iOS.
- Note for the spec: ADR-0004 and issue [What do the CTU imports cover?](https://github.com/MatyasMayer/Chronos/issues/19) keep every Sirius entry as its own Event, with no repeating series, so imported Events never need `RRULE`. Only Events the owner creates with a repeat do. The exception machinery is needed for those only.

**A missing past Event.**

- [Unverified] No source states what either client does when a past entry stops being in the feed. [Reported, general] A subscription is a replace-on-fetch snapshot, and subscribed calendars are read-only copies (Google Help community, snippet only). Google says imported events "don't stay in sync between your 2 accounts" ([Documented](https://support.google.com/calendar/answer/37118)), which is a different mechanism.
- [Judgement] Assume the worst: an entry left out of the Feed disappears from the phone calendar on the next fetch, including past ones. ADR-0004 says a past item is never changed because it went missing, which concerns Chronos data, not the Feed. The Feed is a window onto Chronos, so choosing the window is a spec decision. It also means a broken or rotated feed that serves an empty calendar would erase the schedule from the phone; serve a notice rather than an empty calendar (section 5).

## 5. The secret URL: leaks, rotation, `webcal://`, Basic auth

**Who fetches.**

- [Reported] Google fetches from its own servers; the user agent is `Google-Calendar-Importer` ([botcrawl profile](https://botcrawl.com/bots/google-calendar-importer/), third party). So the URL must be reachable from the public internet, and it is stored in the owner Google account.
- [Documented, but odd] Google wording for adding by URL is "You can only add a calendar with a link if the other person's calendar is public" ([Subscribe to someone else calendar](https://support.google.com/calendar/answer/37100)), with no mention of private or secret feed URLs. Subscribing a secret iCal URL is long-standing practice but is not described on that page, so Google could change it. Google own calendar uses the same pattern for export, a "secret address in iCal format" with the instruction "Only you should know the secret address", and a reset for a leaked one ([Google Help](https://support.google.com/calendar/answer/37648)). That reset is the model for Chronos rotation.
- [Documented] On iPhone the URL goes in Settings, Calendar, Accounts, Add Account, Other, Add Subscribed Calendar, or in Calendar, Add Calendar, Add Subscription Calendar ("Find" on iOS 26 and later) ([Apple](https://support.apple.com/en-us/102301), [iPhone guide](https://support.apple.com/guide/iphone/set-up-mail-contacts-and-calendar-accounts-ipha0d932e96/ios)). Apple says a subscription added to iCloud shows on all of the owner devices, which suggests Apple servers may fetch it ([Unverified]). The developer who reported the 410 problem used an "On My iPhone" subscription, so a device-side fetch also exists.
- [Documented] Google cannot subscribe from the Android or iPhone app; it needs a web browser ([Google Help](https://support.google.com/calendar/answer/37100)). [Reported] a link of the form `https://www.google.com/calendar/render?cid=webcal://...` opens the subscribe screen in a browser, probably only for https feeds ([Simon Willison TIL, 2020, updated 2022](https://til.simonwillison.net/ics/google-calendar-ics-subscribe-link)).

**Ways the URL can leak** [Judgement, from the above]:

- Google, and possibly Apple, store it; so does anyone with access to those accounts, including a Google Workspace admin.
- Reverse-proxy and access logs, the browser history of a one-click subscribe link, a screenshot of Settings, a pasted message.
- It is a bearer token: anyone holding the URL reads every Event and Task in it. Keep the contents minimal (title, time, optional location, a Chronos link that needs login), not Notes or file names.
- Use a long random token (at least 128 bits), https only, `Cache-Control: private`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex`.

**Rotation (the old URL answers 404 or 410).**

- [Reported] iOS does not stop on 404 or 410. One feed owner says subscribers kept fetching a deleted feed every 30 seconds with an iOS 17.4 `dataaccessd` user agent ([Apple forums 751484](https://developer.apple.com/forums/thread/751484), snippet only). Another says iOS ignores 410 and keeps pinging every 15 minutes, with three years of unanswered tickets ([Apple forums 782342](https://developer.apple.com/forums/thread/782342), read in full, no replies). A third asks whether iOS ever stops on repeated 4xx and has no answer ([751488](https://developer.apple.com/forums/thread/751488), snippet only).
- [Unverified] What Google does after the old URL starts failing: keep the last events, clear them, or show an error. And what iPhone shows after the first failure.
- [Judgement] Treat rotation as: the owner re-subscribes on every client, and the old link is dead for data but alive for polling. Practical shape: for a limited time serve the old token a tiny valid feed whose only entry is an all-day notice ("This Chronos feed link was replaced; subscribe again in Settings"), then answer 410. Why: a silent 404 leaves the phone showing stale or no data with no clue; an empty `200` erases the schedule; a notice is visible. The old token reveals nothing else. Log hits on the old token so the owner can see which client still polls.
- Settings text must say that rotation breaks every subscribed client and each must be re-subscribed by hand.

**`webcal://`.**

- [Documented] The IETF draft calls it "the unofficial webcal scheme" and defines nothing about it ([draft](https://datatracker.ietf.org/doc/html/draft-ietf-calext-subscription-upgrade-05)). Apple pages describe typing a "web address" and do not mention `webcal`.
- [Reported] Tapping a `webcal://` link opens the Calendar subscribe prompt on iOS (common practice; no first-hand source, [Unverified] on iOS 27). Google often rejects `webcal://` in its "From URL" field and wants `https://` ([Remember The Milk forum](https://www.rememberthemilk.com/forums/help/7695), [Nextcloud forum](https://help.nextcloud.com/t/webcal-subscriptions-from-iphone-are-never-updated/91751)).
- [Judgement] Publish `https://` as the canonical link, and offer a `webcal://` variant of the same URL as the iPhone tap-to-subscribe button.

**Basic auth.**

- [Documented] iOS supports a username and password on a subscribed calendar when installed by profile: the `com.apple.subscribedcalendar.account` payload has `SubCalAccountHostName`, `SubCalAccountUsername`, `SubCalAccountPassword`, `SubCalAccountUseSSL` ([apple/device-management](https://github.com/apple/device-management/blob/release/mdm/profiles/com.apple.subscribedcalendar.account.yaml)). [Unverified] whether the Add Subscribed Calendar screen also asks for credentials, and whether `user:pass@` in the URL works.
- [Reported] Google cannot fetch an authenticated URL ([Atlassian thread](https://community.atlassian.com/t5/Confluence-questions/How-can-I-get-a-Confluence-calendar-s-events-to-show-up-in/qaq-p/839289), snippet only). This also follows from the "From URL" screen having a single field ([Documented](https://support.google.com/calendar/answer/37100)).
- [Judgement] Basic auth cannot be the only protection, because the owner uses Google. The secret URL is the mechanism.

## 6. Which maintained Node library writes correct feeds

Candidates installed in a temp directory outside the repo on 2026-12-23. All three were fed the same input: a lecture with a time zone (Europe/Prague), a weekly Event with an `EXDATE` and a moved occurrence (`RECURRENCE-ID`) across the 2027-03-28 clock change, a Task as a zero-length timed entry, a Task as an all-day entry, and a cancelled entry with an alarm.

| Package | Version, licence, last published | Result |
| --- | --- | --- |
| [`ical-generator`](https://github.com/sebbo2002/ical-generator) | 11.1.5, MIT, 2026-12-22; Node 22 or 24 and later | **Correct** in all five cases when given a zone generator. |
| [`ics`](https://github.com/adamgibbons/ics) | 3.13.3, ISC, 2026-12-17 | **Wrong or incomplete** for this use. |
| [`ts-ics`](https://github.com/Neuvernetzung/ts-ics) | 2.4.10, MIT, 2026-12-17 | Correct only with hand-built zone data; easy to get wrong. |

`ical.js` 2.2.1 (MPL-2.0) is a parser; I used it only to expand and check output. `@touch4it/ical-timezones` 1.9.0 (ISC) generates `VTIMEZONE` text.

**`ical-generator`** [Observed]:

- Wrote `TZID=Europe/Prague` local times for timed entries, `VALUE=DATE` for all-day (plus two `X-MICROSOFT-*` all-day flags), `RRULE`, `EXDATE`, and a second `VEVENT` with the same `UID` and a `RECURRENCE-ID` for the moved occurrence. Expanded with `ical.js` the series was correct across the clock change (section 4).
- With `@touch4it/ical-timezones` supplying `VTIMEZONE`, the zone block was correct. Without it, no `VTIMEZONE` at all (RFC 5545 expects one).
- The `ttl` option wrote both `REFRESH-INTERVAL;VALUE=DURATION:PT1H` and `X-PUBLISHED-TTL:PT1H`. `stamp` (per event) is settable, so output can be byte-stable. Long titles with Czech characters were folded without splitting a character.
- `URL;VALUE=URI`, `CATEGORIES`, `LOCATION`, `STATUS:CANCELLED`, `VALARM` all emitted correctly.
- Warts: an Event given an `end` equal to `start` writes `DTEND` equal to `DTSTART`, which RFC 5545 section 3.8.2.2 forbids; omit `end` for a zero-length entry (then it writes none, correct). `SEQUENCE:0` is always written unless set. A calendar-level extra property (`cal.x(...)`) was written after the last `VEVENT`, while RFC 5545 section 3.4 puts calendar properties first. An event `color` option produced no output. A calendar-level `COLOR` or `X-APPLE-CALENDAR-COLOR` therefore needs checking in the output or post-processing. No `VTODO` support, which does not matter here.

**`ics`** [Observed]:

- No `TZID` support: `startInputType` and `startOutputType` allow only `utc` and `local`, and a `timezone` key is rejected ("unspecified keys").
- `exclusionDates` and `recurrenceId` are converted as if they were local time of the machine running Node. On a machine in Europe/Prague I passed 2027-03-29T07:15Z and 2027-04-05T07:15Z, and it wrote `EXDATE:20270329T051500Z` and `RECURRENCE-ID:20270405T051500Z`, two hours early. The exception would silently miss its occurrence. [Judgement] Output would depend on the server time zone.
- Repeating Events can only be written in UTC, so an `RRULE` drifts an hour at the clock change.
- Zero-length is written correctly as `DURATION:PT0S`; `STATUS:CANCELLED` and `VALARM` are fine.

**`ts-ics`** [Observed]:

- Supports `VTODO`, `TZID`, `RECURRENCE-ID`, `EXDATE`, and writes a `VTIMEZONE`, but only from data the caller builds. It carries no zone rules. Months are zero-based in `byMonth` (I passed 3 and got `BYMONTH=4`, a month late; the source writes `n+1`), so a hand-built Prague zone with the obvious values shifts every occurrence by an hour. With 2 and 9 the zone block is correct, though its `DTSTART` came out at 03:00 where I gave 02:00. Usable but a footgun; dates are `{date, local: {date, timezone, tzoffset}}` pairs the caller must fill in correctly.

[Judgement] Use `ical-generator` with `@touch4it/ical-timezones` (or `timezones-ical-library`, Apache-2.0, not tested), and pin the exact versions. Add a test that round-trips the generated feed through `ical.js` and compares expanded times, including a series across a clock change. Post-process or avoid the properties that were dropped or misplaced. `VTODO` is not needed (section 1).

## 7. Recommended feed shape

[Judgement] throughout; every choice rests on a source above or a test below.

- **How many feeds.** Two: **Events** and **Task due dates**. Both apps make each subscription its own calendar with its own colour and visibility switch, and neither is known to read `COLOR` or `CATEGORIES` (section 3), so separate feeds are the only filter the owner controls on the phone. One token covers both, so rotation replaces both. Issue [What does the calendar feed include?](https://github.com/MatyasMayer/Chronos/issues/24) decides this; the evidence leans to two.
- **Which Subjects.** Everything, no per-Subject feeds; neither client can filter by Subject.
- **Entries.** `VEVENT` only; no `VTODO`, no `VALARM`.
  - Event: timed with `TZID` plus `VTIMEZONE`, or all-day with `VALUE=DATE`. `SUMMARY` is the title; `LOCATION` if set; `DESCRIPTION` holds the Subject name and a Chronos link; `URL` is the Chronos link (harmless if dropped).
  - Task with a due date and no time: all-day on that date, `SUMMARY` "Due: <title>", `TRANSP:TRANSPARENT` so it does not mark the owner busy.
  - Task with a due time: pending device test, between a zero-length entry (no `DTEND`) and a 15-minute block ending at the due time.
  - Ticked Task and Task with no due date: left out. Cancelled Events and soft-deleted items: left out, unless the Google test shows `STATUS:CANCELLED` hides the entry, in which case emit it for Cancelled ones.
- **Identity.** `UID` is the item ID plus a fixed domain; never regenerated, never reused after deletion. `SEQUENCE` is the item revision number (items carry one already, per issue [What's in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10)). `DTSTAMP` and `LAST-MODIFIED` are the item update time, never the current time.
- **Calendar header.** `VERSION:2.0`, `PRODID`, `X-WR-CALNAME` and `NAME` ("Chronos Events", "Chronos Task due dates"), `REFRESH-INTERVAL;VALUE=DURATION:PT1H`, `X-PUBLISHED-TTL:PT1H`, and `COLOR` (CSS name) with `X-APPLE-CALENDAR-COLOR` placed before the first `VEVENT`, checked by a test.
- **Window.** From the start of the previous Semester (or 12 months back, whichever is longer) to 12 months ahead. Past entries leaving the window leave the phone too (section 4); Chronos stays the record. The exact figure is the owner choice.
- **Time zone.** `Europe/Prague` unless the Event states another; every timed entry has a `TZID`; repeating Events never use UTC; no floating times.
- **HTTP.** `https://` URL ending `.ics`; `Content-Type: text/calendar; charset=utf-8`; `ETag` and `Last-Modified` with `304`; `Cache-Control: private, max-age=300`; `Referrer-Policy: no-referrer`; `X-Robots-Tag: noindex`. Token of at least 128 random bits in the path, stored hashed. Served by the same server as the app, from the same data layer.
- **Rotation.** A new token replaces the old for both feeds. The old token serves the one-entry notice feed for a limited time, then 410. Hits on the old token are logged and shown in Settings.
- **Settings.** One block per client: iPhone (a `webcal://` link and the manual steps), Google Calendar (the `https://` link, to paste on a computer, since the Google app cannot subscribe), and a rotate button with the consequences stated.

## 8. Device tests (short list)

Do these with the first working Feed, on a real iPhone (iOS 27) and Google Calendar in a browser. Keep server logs for all of them (user agent, IP, `If-None-Match`, `If-Modified-Since`).

1. **Subscribe and fetcher.** Tap the `webcal://` link on the iPhone; add the `https://` link in Google on a computer. Log who fetches (Apple or Google IPs, or the phone), the user agent, and whether conditional headers arrive. Try credentials in the iPhone subscribe screen and `https://user:pass@host/...`.
2. **Task shapes.** One all-day, one zero-length timed (no `DTEND`) and one 15-minute entry, all due 23:59. Look at day, week, list and month views in both apps. Also confirm whether a `VTODO` in a throwaway feed shows on iPhone Calendar or Reminders.
3. **Refresh.** Edit an entry and time how long each app takes to show it, with `REFRESH-INTERVAL` at `PT15M` on one feed and absent on another. Check whether pull-to-refresh and Fetch New Data change it.
4. **Properties.** One entry each with `VALARM`, `URL`, `CATEGORIES`, `STATUS:CANCELLED`, `TRANSP:TRANSPARENT`, calendar-level and event-level `COLOR`, and `X-APPLE-CALENDAR-COLOR`. Record kept, dropped, shown how.
5. **Time zones.** A weekly 09:15 Prague entry across 2027-03-28 with one `EXDATE` and one moved occurrence; look at it with the iPhone set to Prague and to another zone, and in Google with its own time zone changed. Repeat without `VTIMEZONE`.
6. **Removal and window.** Delete an entry and shorten the window: do past entries and deleted ones vanish, and after how long?
7. **Rotation.** Rotate; leave the old URL serving the notice feed, then 410, then 404; watch what each app shows and whether polling continues (log).

## 9. Proposed conclusions for the owner

- **ADR: The Feed carries only events.** Tasks with a due date go in as all-day events (shape pending test); no `VTODO`, no `VALARM`; reminders stay Web Push (consistent with ADR-0001, no conflict). Why: Google drops `VTODO` and `VALARM`; iPhone support is unproven.
- **ADR: The Feed link is a rotatable secret and rotation costs a re-subscribe.** Long random token, hashed at rest, one token for all feeds, old token answers a notice then 410, no promise that Basic auth works. Why: Google fetches from its own servers and cannot send credentials; iOS keeps polling dead URLs.
- **ADR (smaller, may fold into the spec): `ical-generator` with `@touch4it/ical-timezones` and a round-trip test.** Alternatives `ics` (wrong exception times) and `ts-ics` (hand-built zones) rejected.
- **Glossary term: Feed.** The read-only iCalendar subscription Chronos publishes for the owner calendar apps; not an Import. Avoid: subscription, export. The Import entry already lists "Feed" under Avoid.
- **Glossary term: Feed link.** The secret URL that identifies and protects a Feed; rotating it replaces it and breaks every subscription to the old one. Avoid: token, calendar URL.
- **Spec change: Feed endpoints and content.** Two feeds (Events, Task due dates), entries as in section 7, the window, `UID` and `SEQUENCE` rules, headers, `VTIMEZONE` and no floating times.
- **Spec change: Settings, Feed block.** Per-client subscribe steps (iPhone `webcal://`; Google needs a computer), the rotate button with its consequences, the old-link hit log, and the warning that Google can lag half a day.
- **Spec change: Feed request log.** Keep user agent, IP and conditional headers for the Feed for the first weeks, to learn the unverified rows.
- **Spec change: test plan.** A round-trip test of the generated Feed through `ical.js`, including a series across a clock change and an `EXDATE`.

## 10. What is still unverified

Everything in the Unverified cells and all of section 8. In particular: whether iPhone Calendar shows `VTODO`; which `VALARM`, `COLOR`, `URL`, `CATEGORIES` and `STATUS:CANCELLED` behaviours hold on iOS 27 and current Google Calendar; every hint, `ETag` and `Last-Modified` row; how Google handles a missing entry and a dead URL; whether Apple servers or the phone fetch an iCloud subscription; and Basic auth on the iPhone. The `ics` and `ts-ics` results are specific to the versions tested and to a machine in Europe/Prague.

## Sources

Primary: [Google: subscribe to a calendar](https://support.google.com/calendar/answer/37100), [Google: import events](https://support.google.com/calendar/answer/37118), [Google: secret address](https://support.google.com/calendar/answer/37648), [Apple: calendar subscriptions](https://support.apple.com/en-us/102301), [Apple: iPhone accounts](https://support.apple.com/guide/iphone/set-up-mail-contacts-and-calendar-accounts-ipha0d932e96/ios), [Apple MDM subscribed calendar payload](https://github.com/apple/device-management/blob/release/mdm/profiles/com.apple.subscribedcalendar.account.yaml), [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.html), [RFC 7986](https://www.rfc-editor.org/rfc/rfc7986.html), [draft-ietf-calext-subscription-upgrade](https://datatracker.ietf.org/doc/html/draft-ietf-calext-subscription-upgrade-05). Libraries: [ical-generator](https://github.com/sebbo2002/ical-generator), [ics](https://github.com/adamgibbons/ics), [ts-ics](https://github.com/Neuvernetzung/ts-ics), [ical.js](https://github.com/kewisch/ical.js), [@touch4it/ical-timezones](https://www.npmjs.com/package/@touch4it/ical-timezones). Everything else is linked inline and labelled Reported.
