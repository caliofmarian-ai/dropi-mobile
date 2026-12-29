import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  communityOfferCalendarWeeks,
  communityOfferExpiryOn,
  communityOfferExpiryRefreshDelay,
  communityOfferHistoryExpiry,
  formatCommunityOfferExpiry,
  isFutureCommunityOfferExpiry,
  isSelectableCommunityOfferExpiry,
  latestCommunityOfferExpiryDay,
  MAX_COMMUNITY_OFFER_EXPIRY_MS,
} from "../lib/community-offer-expiry";

test("a Monday-first calendar aligns leap day and keeps adjacent months out", () => {
  const weeks = communityOfferCalendarWeeks(new Date(2028, 1, 14, 12));
  assert.deepEqual(weeks[0].map((day) => day?.getDate() ?? null), [null, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(weeks.at(-1)?.map((day) => day?.getDate() ?? null), [28, 29, null, null, null, null, null]);
});

test("only strictly future end-of-day instants can be used", () => {
  const yesterday = communityOfferExpiryOn(new Date(2026, 10, 29, 12));
  const today = communityOfferExpiryOn(new Date(2026, 10, 30, 12));
  const tomorrow = communityOfferExpiryOn(new Date(2026, 11, 1, 12));

  assert.equal(isFutureCommunityOfferExpiry(null, today), false);
  assert.equal(isFutureCommunityOfferExpiry(new Date(NaN), today), false);
  assert.equal(isFutureCommunityOfferExpiry(yesterday, today), false);
  assert.equal(isFutureCommunityOfferExpiry(today, today), false);
  assert.equal(isFutureCommunityOfferExpiry(today, new Date(today.getTime() - 1)), true);
  assert.equal(isFutureCommunityOfferExpiry(tomorrow, today), true);
});

test("local expiry maps to a stable instant across Manila and a Dublin DST boundary", () => {
  const previousTimezone = process.env.TZ;
  try {
    process.env.TZ = "Asia/Manila";
    const expiry = communityOfferExpiryOn(new Date(2026, 2, 29, 12));
    assert.equal(expiry.toISOString(), "2026-03-29T15:59:59.000Z");

    process.env.TZ = "Europe/Dublin";
    assert.equal(communityOfferExpiryOn(new Date(2026, 2, 28, 12)).toISOString(), "2026-03-28T23:59:59.000Z");
    assert.equal(communityOfferExpiryOn(new Date(2026, 2, 29, 12)).toISOString(), "2026-03-29T22:59:59.000Z");
    assert.equal(expiry.toISOString(), "2026-03-29T15:59:59.000Z");
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test("only local end-of-day expiries that fit the stored range can be selected", () => {
  const previousTimezone = process.env.TZ;
  try {
    const now = new Date("2038-01-16T00:00:00Z");
    const cutoff = new Date(MAX_COMMUNITY_OFFER_EXPIRY_MS);
    assert.equal(isSelectableCommunityOfferExpiry(cutoff, now), true);
    assert.equal(isSelectableCommunityOfferExpiry(new Date(cutoff.getTime() + 1_000), now), false);

    for (const [timezone, lastDay] of [["Europe/Dublin", 18], ["Asia/Manila", 18], ["America/Los_Angeles", 17]] as const) {
      process.env.TZ = timezone;
      const day = latestCommunityOfferExpiryDay();
      assert.equal(day.getDate(), lastDay);
      assert.equal(isSelectableCommunityOfferExpiry(communityOfferExpiryOn(day), now), true);
      day.setDate(day.getDate() + 1);
      assert.equal(isSelectableCommunityOfferExpiry(communityOfferExpiryOn(day), now), false);
    }
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test("the form uses the calendar and rechecks the selected instant after preparing photos", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const calendar = readFileSync("components/community-offer-calendar.tsx", "utf8");
  assert.match(form, /<CommunityOfferCalendar\b/);
  assert.doesNotMatch(form, /<TextInput[^>]*value=\{expiryDate\}/);
  assert.match(calendar, /const selectable = isSelectableCommunityOfferExpiry\(expiry, now\)/);
  assert.match(calendar, /if \(!locked && isSelectableCommunityOfferExpiry\(expiry, new Date\(\)\)\) onSelect\(expiry\)/);
  assert.match(calendar, /const canGoForward = visibleMonth < lastMonth/);
  assert.match(calendar, /accessibilityLabel="Next month"[\s\S]*?accessibilityState=\{\{ disabled: nextDisabled \}\}[\s\S]*?disabled=\{nextDisabled\}/);
  assert.match(calendar, /disabled=\{disabled\}/);
  assert.match(calendar, /aria-pressed=\{selected\}/);
  assert.match(form, /aria-expanded=\{showExpiryCalendar\}/);
  assert.match(form, /expiryLabel = expiryDate \? formatCommunityOfferExpiry\(expiryDate\) : null/);
  assert.match(form, /accessibilityLabel=\{expiryLabel \? `Offer expiry, \$\{expiryLabel\}/);
  assert.match(form, /await imageToBase64\(image\)[\s\S]*?!isFutureCommunityOfferExpiry\(expiresAt, new Date\(\)\)[\s\S]*?await createOffer\.mutateAsync\(/);
});

test("checking a saved submission disables the open calendar and preserves selection", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const calendar = readFileSync("components/community-offer-calendar.tsx", "utf8");
  assert.match(form, /offerDraftLocked = isSubmittingOffer \|\| isCheckingOfferSubmission/);
  assert.match(form, /showExpiryCalendar && isCheckingOfferSubmission[\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?Expiry editing is paused while checking the previous submission\./);
  assert.match(form, /<CommunityOfferCalendar\s+now=\{expiryClock\}\s+selectedExpiry=\{expiryDate\}\s+locked=\{offerDraftLocked\}/);
  assert.match(calendar, /const previousDisabled = locked \|\| !canGoBack/);
  assert.match(calendar, /const nextDisabled = locked \|\| !canGoForward/);
  assert.match(calendar, /accessibilityLabel="Previous month"\s+accessibilityState=\{\{ disabled: previousDisabled \}\}\s+disabled=\{previousDisabled\}/);
  assert.match(calendar, /accessibilityState=\{\{ disabled: locked \}\}\s+disabled=\{locked\}\s+onPress=\{\(\) => setMonth\(currentMonth\)\}/);
  assert.match(calendar, /const disabled = locked \|\| !selectable;\s*const selected = selectable && selectedExpiry\?\.toDateString\(\) === day\.toDateString\(\)/);
  assert.match(calendar, /accessibilityState=\{\{ disabled, selected \}\}\s+disabled=\{disabled\}/);
});

test("the expiry calendar returns to the current month without selecting an expiry", () => {
  const calendar = readFileSync("components/community-offer-calendar.tsx", "utf8");
  assert.match(calendar, /const canGoBack = visibleMonth > currentMonth;/);
  const shortcut = calendar.match(/\{canGoBack && \(\s*<TouchableOpacity[^>]*onPress=\{\(\) => setMonth\(currentMonth\)\}[\s\S]*?<\/TouchableOpacity>/)?.[0];
  assert.ok(shortcut);
  assert.match(shortcut, /Go to current month/);
  assert.doesNotMatch(shortcut, /onSelect\(/);
});

test("the expiry label uses the offset at the saved instant in the viewer's time zone", () => {
  const saved = "2026-03-29T22:59:59.000Z";
  const expiry = new Date(saved);
  const previousTimezone = process.env.TZ;
  try {
    for (const [timezone, offset] of [
      ["UTC", "UTC"],
      ["Europe/Dublin", "UTC+01:00"],
      ["Asia/Manila", "UTC+08:00"],
      ["America/St_Johns", "UTC-02:30"],
    ]) {
      process.env.TZ = timezone;
      const localTime = expiry.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
      assert.equal(formatCommunityOfferExpiry(expiry), `${localTime} (${offset})`);
      assert.equal(expiry.toISOString(), saved);
    }
    process.env.TZ = "Europe/Dublin";
    assert.match(formatCommunityOfferExpiry(new Date("2026-03-28T23:59:59.000Z")), /\(UTC\)$/);
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test("offer history keeps the saved instant and expires at the server boundary", () => {
  const saved = "2026-11-30T15:59:59.000Z";
  const instant = new Date(saved);
  assert.equal(communityOfferHistoryExpiry(saved, new Date(instant.getTime() - 1))?.expired, false);
  assert.deepEqual(communityOfferHistoryExpiry(saved, instant), { date: instant, expired: true });
  assert.equal(communityOfferHistoryExpiry("invalid", instant), null);
});

test("offer history uses the persisted expiry and updates with the screen clock", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  assert.match(form, /expiry: communityOfferHistoryExpiry\(offer.expiresAt, expiryClock\)/);
  assert.match(form, /ownOffers\.reduce\(\s*\(earliest, \{ canClose, expiry \}\) =>\s*canClose && expiry && !expiry.expired \? Math.min\(earliest, expiry.date.getTime\(\)\)/);
  assert.match(form, /hasFutureExpiry \? expiryDate.getTime\(\) : Infinity/);
  assert.match(form, /showExpiryCalendar && isFutureCommunityOfferExpiry\(todayExpiry, expiryClock\)\s*\? Math.min\(nextOfferExpiry, todayExpiry.getTime\(\)\)/);
  assert.match(form, /setTimeout\(\(\) => setExpiryClock\(new Date\(\)\), communityOfferExpiryRefreshDelay\(nextExpiry, Date.now\(\)\)\)/);
  assert.match(form, /canClose && expiry\?\.expired \? "Expired" : OFFER_STATUS_LABELS\[offer.status\]/);
  assert.match(form, /\{canClose && expiry\?\.expired && \([\s\S]*?Recorded moderation status: \{OFFER_STATUS_LABELS\[offer.status\]\}/);
  assert.match(form, /Offer expiry: \$\{formatCommunityOfferExpiry\(expiry.date\)\}/);
});

test("the expiry clock waits at most until the next deadline or periodic recheck", () => {
  const now = Date.parse("2026-12-02T11:00:00Z");
  assert.equal(communityOfferExpiryRefreshDelay(now + 4_000, now), 4_000);
  assert.equal(communityOfferExpiryRefreshDelay(now, now), 0);
  assert.equal(communityOfferExpiryRefreshDelay(now - 1, now), 0);
  assert.equal(communityOfferExpiryRefreshDelay(now + 90_000, now), 30_000);
  assert.equal(communityOfferExpiryRefreshDelay(Infinity, now), 30_000);
});

test("offer history uses an account-specific query and distinguishes errors from empty results", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  assert.match(form, /offerHistoryInput = user \? \{ viewerId: user.id \} : undefined/);
  assert.match(form, /myCommunityOffers\.useQuery\(offerHistoryInput/);
  assert.match(form, /offerHistory\.filter\(\(offer\) => offer.ownerId === user\?\.id\)/);
  assert.match(form, /offerHistoryUnavailable = token === null \|\| offersQuery\.isPaused \|\| \(offerHistoryReadOnOpen && offersQuery\.isError\)/);
  assert.match(form, /offerHistoryReady = isFocused && offersQuery\.isSuccess && !offerHistoryUnavailable && !offerHistoryChecking/);
  assert.match(form, /offerHistoryUnavailable \? \([\s\S]*?Offer history could not be loaded/);
  assert.match(form, /offerHistoryChecking \? \([\s\S]*?offerHistoryReady && visibleOffers\.length === 0[\s\S]*?viewedOfferId === null \? "No community offers yet\." : "This offer is unavailable in your history\."/);
});

test("the owner can refresh moderation status and expiry without leaving the offer form", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  assert.match(form, /const refreshOfferHistory = useCallback\(\(\) => \{\s*setOfferToClose\(null\);\s*setExpiryClock\(new Date\(\)\);\s*void refetchOfferHistory\(\{ cancelRefetch: false \}\);/);
  assert.match(form, /useRefreshOnForeground\(token !== null && offerHistoryInput !== undefined, refreshOfferHistory\)/);
  assert.match(form, /enabled: isFocused && token !== null && offerHistoryInput !== undefined/);
  assert.match(form, /disabled=\{offersQuery\.isFetching\}\s*onPress=\{refreshOfferHistory\}/);
  assert.match(form, /offerHistoryUnavailable \? "Retry offer history" : "Refresh offer history"/);
});

test("the seller sees the recorded moderation decision without internal notes", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  assert.match(form, /pending_review: "Pending review"/);
  assert.match(form, /decisionAt: offer\.moderatedAt && \(offer\.status === "approved" \|\| offer\.status === "rejected"\)/);
  assert.match(form, /decisionAt && Number\.isFinite\(decisionAt\.getTime\(\)\)[\s\S]*?Moderation decision: \{decisionAt\.toLocaleString/);
  assert.doesNotMatch(form, /offer\.(moderationNote|moderatedBy)/);
});

test("an offer submission holds the tap guard through photo preparation and expiry validation", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const handler = form.slice(form.indexOf("async function submitOffer()"), form.indexOf("async function submitParcel()"));
  assert.match(handler, /if \([\s\S]*?\|\| offerSubmission.current \|\| photoPickerInFlight.current\) return;/);
  assert.match(handler, /offerSubmission.current = true;[\s\S]*?setIsSubmittingOffer\(true\);[\s\S]*?await imageToBase64\(image\)/);
  assert.match(handler, /await createOffer\.mutateAsync\([\s\S]*?finally \{\s*offerSubmission.current = false;\s*setIsSubmittingOffer\(false\);/);
  assert.match(form, /const offerSubmitDisabled = !offerAttemptKey \|\| photoControlsDisabled \|\|/);
});

test("offer drafts and in-flight photo preparation stay with the signed-in customer", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const handler = form.slice(form.indexOf("async function submitOffer()"), form.indexOf("async function submitParcel()"));
  assert.match(form, /<P2pAccountScreen key=\{customer\?\.id \?\? "signed-out"\} user=\{customer\}/);
  assert.match(form, /useLayoutEffect\(\(\) => \{\s*accountScreenActive\.current = true;\s*return \(\) => \{ accountScreenActive\.current = false; \};/);
  assert.match(form, /createCommunityOfferWithReceipt\.useMutation\(\{ networkMode: "always", retry: false \}\)/);
  assert.match(handler, /await imageToBase64\(image\)[\s\S]*?if \(!isCurrent\(\)\) return;[\s\S]*?getMarketplaceSubmissionAttempt\(offerAttemptKey\);[\s\S]*?if \(!isCurrent\(\)\) return;[\s\S]*?await createOffer\.mutateAsync\(\{\s*viewerId: offerHistoryInput\.viewerId,/);
  assert.match(handler, /if \(!isCurrent\(\)\) return;\s*setCanCheckOfferSubmission\(!cleared\);\s*if \(!savedOffer.recovered\) resetOfferForm\(\);[\s\S]*?Alert\.alert\("Submitted/);
});

test("seller submission feedback routes confirmed limits and uncertain replies to the relevant action", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const handler = form.slice(form.indexOf("async function submitOffer()"), form.indexOf("function stopParcelLocation("));
  const failure = handler.slice(handler.indexOf("} catch (error)"));
  assert.match(failure, /if \(!isCurrent\(\)\) return;/);
  assert.match(failure, /if \(!requestStarted\) \{\s*return Alert.alert\("Offer could not be prepared"/);
  assert.match(failure, /code === "BAD_REQUEST"[\s\S]*?Alert.alert\("Offer details rejected"/);
  assert.match(failure, /code === "FORBIDDEN" \|\| code === "UNAUTHORIZED"[\s\S]*?Alert.alert\("Offer submission denied"/);
  assert.match(failure, /code === "CONFLICT"[\s\S]*?Active offer limit reached[\s\S]*?View my offers[\s\S]*?if \(!isCurrent\(\)\) return;\s*showAllOffers\(\);\s*refreshOfferHistory\(\);\s*screenScroll.current\?\.scrollTo\(\{ y: offerHistoryTop.current/);
  assert.match(failure, /Submission not confirmed[\s\S]*?text: "Check previous submission", onPress: \(\) => void checkPreviousOfferSubmission\(\)/);
  assert.doesNotMatch(failure, /resetOfferForm|finishMarketplaceSubmissionAttempt|createOffer\.mutateAsync/);
});

test("the owner can check an uncertain submission after restart without sending another offer", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const check = form.slice(form.indexOf("async function checkPreviousOfferSubmission()"), form.indexOf("async function submitOffer()"));
  assert.match(form, /@dropi_community_offer_submission_v1:\$\{user.id\}/);
  assert.match(form, /useEffect\(\(\) => \{\s*if \(!offerAttemptKey\) return;[\s\S]*?readMarketplaceSubmissionAttempt\(offerAttemptKey\)/);
  assert.match(form, /offerAttemptKey && canCheckOfferSubmission[\s\S]*?Check previous submission/);
  assert.match(form, /if \(!cancelled && !offerSubmission.current && isCurrentSession\(token\)\) \{\s*setCanCheckOfferSubmission\(available\);/);
  assert.match(form, /readMarketplaceSubmissionAttempt\(offerAttemptKey\)\.then\(\s*\(attemptId\) => showCheck\(attemptId !== null\),\s*\(\) => showCheck\(true\),/);
  assert.match(check, /readMarketplaceSubmissionAttempt\(offerAttemptKey\)[\s\S]*?if \(!isCurrent\(\)\) return;[\s\S]*?myCommunityOfferSubmissionReceipt\.fetch/);
  assert.match(check, /if \(attemptId === null\) \{\s*setCanCheckOfferSubmission\(false\);\s*return Alert\.alert\("No submission to check"[\s\S]*?myCommunityOfferSubmissionReceipt\.fetch/);
  assert.match(check, /No submission confirmed yet/);
  assert.match(check, /setRecoveredOffer\(\{ listingId: saved\.listingId, token \}\);[\s\S]*?Offer #\$\{saved\.listingId\}/);
  assert.match(check, /Previous submission found/);
  assert.match(check, /Submission check unavailable/);
  assert.doesNotMatch(check, /mutateAsync|getMarketplaceSubmissionAttempt|finishMarketplaceSubmissionAttempt|resetOfferForm/);
});

test("offer recovery identifies only the recorded listing in the current owner's history", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  assert.match(form, /recoveredOffer && isCurrentSession\(recoveredOffer.token\) \? recoveredOffer.listingId : null/);
  assert.match(form, /offerHistory\.filter\(\(offer\) => offer\.ownerId === user\?\.id\)/);
  assert.match(form, /visibleOffers\.map\([\s\S]*?offer\.id === recoveredListingId \? "Recovered submission · " : ""\}Offer #\{offer\.id\}/);
  const submit = form.slice(form.indexOf("async function submitOffer()"), form.indexOf("function stopParcelLocation("));
  assert.match(submit, /if \(savedOffer.recovered\) \{\s*setRecoveredOffer\(\{ listingId: savedOffer\.listingId, token \}\);[\s\S]*?setRecoveredOffer\(null\);/);
});

test("closing an offer shows the recorded result or asks the owner to check the status", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const handler = form.slice(form.indexOf("async function closeCommunityOffer("), form.indexOf("function selectPriceCurrency("));
  assert.match(form, /closeCommunityOffer\.useMutation\(\{ networkMode: "always", retry: false \}\)/);
  assert.match(handler, /const isCurrent = \(\) => accountScreenActive\.current && isCurrentSession\(token\)/);
  assert.match(handler, /if \(!offerHistoryInput \|\| !isCurrent\(\) \|\| !offerHistoryReady \|\| offerCloseInFlight\.current\s*\|\| offerToClose\?\.listingId !== listingId \|\| offerToClose\.viewerId !== offerHistoryInput\.viewerId\s*\|\| !ownOffers\.some/);
  assert.match(handler, /offerCloseInFlight\.current = true;[\s\S]*?await closeOffer\.mutateAsync\(\{ listingId, viewerId: offerHistoryInput\.viewerId \}\);\s*if \(!isCurrent\(\)\) return;[\s\S]*?setData\(offerHistoryInput,[\s\S]*?offer\.id === listingId && offer\.ownerId === offerHistoryInput\.viewerId\s*\? \{ \.\.\.offer, status: "closed" \}/);
  assert.match(handler, /catch \(error\) \{\s*if \(!isCurrent\(\)\) return;[\s\S]*?code === "CONFLICT"[\s\S]*?Alert\.alert\("Offer status changed"[\s\S]*?Alert\.alert\("Offer closure could not be confirmed"/);
  assert.match(handler, /await refetchOfferHistory\(\{ cancelRefetch: true \}\)[\s\S]*?if \(!isCurrent\(\)\) return;/);
  assert.match(handler, /history\?\.isSuccess && !history\.isPaused && history\.data\?\.some[\s\S]*?offer\.id === listingId && offer\.ownerId === offerHistoryInput\.viewerId && offer\.status === "closed"/);
  assert.match(handler, /publicCommunityOffers\.invalidate\(\);\s*return Alert\.alert\("Offer closed"/);
  assert.match(handler, /code === "NOT_FOUND"[\s\S]*?Alert\.alert\("Offer unavailable"[^;\n]*#\$\{listingId\}/);
  assert.match(handler, /code === "FORBIDDEN" \|\| code === "UNAUTHORIZED"[\s\S]*?Alert\.alert\("Offer closure denied"[^;\n]*#\$\{listingId\}/);
  assert.equal(handler.match(/offer #\$\{listingId\}/gi)?.length, 5);
  assert.equal(handler.match(/closeOffer\.mutateAsync\(/g)?.length, 1);
  assert.match(handler, /finally \{\s*if \(isCurrent\(\) && !rereadHistory\) void utils\.p2p\.myCommunityOffers\.invalidate\(offerHistoryInput\);\s*offerCloseInFlight\.current = false;/);
  assert.match(form, /disabled=\{closeOffer\.isPending\}\s*onPress=\{\(\) => void closeCommunityOffer\(offer\.id\)\}/);
  assert.match(form, /offerToClose\?\.listingId === offer\.id && offerToClose\.viewerId === offer\.ownerId/);
  assert.match(form, /Close community offer #\{offer\.id\}\?/);
  assert.match(form, /accessibilityLabel=\{\`Keep community offer #\$\{offer\.id\}\`\}\s*onPress=\{\(\) => setOfferToClose\(null\)\}/);
  assert.match(form, /accessibilityLabel=\{\`Confirm closure for community offer #\$\{offer\.id\}\`\}/);
  assert.match(form, /onPress=\{\(\) => setOfferToClose\(null\)\}[\s\S]*?Keep offer/);
  assert.match(form, /onPress=\{\(\) => void closeCommunityOffer\(offer\.id\)\}[\s\S]*?Confirm closure/);
  assert.match(form, /onPress=\{\(\) => setOfferToClose\(\{ listingId: offer\.id, viewerId: offer\.ownerId \}\)\}/);
  assert.match(form, /closeOffer\.variables\?\.listingId === offer\.id \? "Closing…" : "Close offer"/);
});

test("moderation rechecks on foreground return and waits for a successful current queue", () => {
  const screen = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  assert.match(screen, /useRefreshOnForeground\(token !== null, refreshQueue\)/);
  assert.match(screen, /queueReady = pending\.isSuccess && !queueUnavailable && !queueChecking/);
  assert.match(screen, /if \(decisionInFlight\.current \|\| !queueReady\) return/);
  assert.match(screen, /Checking moderation queue/);
  assert.match(screen, /refetchPending\(\{ cancelRefetch: true \}\)[\s\S]*?!canApplyRefresh\(\) \|\| !result\.isSuccess \|\| result\.isPaused \|\| result\.isFetching/);
  assert.match(screen, /result\.data\.some\(\(listing\) => listing\.id === current\.listingId\) \? current : null/);
});

test("an owner must reconfirm closure after their offer history is rechecked", () => {
  const form = readFileSync("app/p2p.tsx", "utf8");
  const handler = form.slice(form.indexOf("async function closeCommunityOffer("), form.indexOf("function selectPriceCurrency("));
  assert.match(form, /refreshOfferHistory = useCallback\(\(\) => \{\s*setOfferToClose\(null\);\s*setExpiryClock/);
  assert.match(form, /if \(!offerHistoryReady\) setOfferToClose\(null\);\s*\}, \[offerHistoryReady\]\)/);
  assert.match(form, /offerHistory = offerHistoryReady \? offersQuery\.data : \[\]/);
  assert.match(handler, /!offerHistoryReady[\s\S]*?!ownOffers\.some\(\(\{ offer, canClose \}\) => offer\.id === listingId && canClose\)\) return;/);
});
