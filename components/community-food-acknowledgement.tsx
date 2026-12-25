import { useEffect, useRef, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import {
  COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION,
  COMMUNITY_FOOD_ACKNOWLEDGEMENT_TEXT,
} from "@/shared/community-food-acknowledgement";

function requiresOfferRecheck(error: unknown): boolean {
  const code = (error as { data?: { code?: string } } | null)?.data?.code;
  return Boolean(code && ["BAD_REQUEST", "CONFLICT", "NOT_FOUND", "FORBIDDEN", "UNAUTHORIZED"].includes(code));
}

/** Mounted separately for each account, zone, listing and disclosure revision. */
export function CommunityFoodAcknowledgement({ listingId, viewerId, zone, disclosureRevision, onRecheck }: {
  listingId: number;
  viewerId: number;
  zone: string;
  disclosureRevision: string;
  onRecheck: () => void;
}) {
  const colors = useColors();
  const { token, isCurrentSession } = useDropiAuth();
  const active = useRef(true);
  const writing = useRef(false);
  const [checked, setChecked] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [needsRecheck, setNeedsRecheck] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const target = { listingId, viewerId, zone, disclosureRevision, policyVersion: COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION };
  const receiptQuery = trpc.p2p.myCommunityFoodAcknowledgement.useQuery(target, {
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  });
  const acknowledgement = trpc.p2p.acknowledgeCommunityFood.useMutation({ retry: false, networkMode: "always" });

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  function isCurrent() {
    return active.current && isCurrentSession(token);
  }

  async function checkSavedAcknowledgement() {
    if (!isCurrent()) return;
    setMessage(null);
    setReconciling(true);
    try {
      const result = await receiptQuery.refetch({ cancelRefetch: false });
      if (!isCurrent()) return;
      if (result.isSuccess && result.data !== undefined) {
        setUncertain(false);
        setMessage(result.data ? null : "No saved acknowledgement was found. You can try again.");
        if (result.data) setChecked(false);
      } else if (requiresOfferRecheck(result.error)) {
        setChecked(false);
        setNeedsRecheck(true);
        setUncertain(false);
        setMessage("This acknowledgement is unavailable in the current account and zone. Check the offer again.");
      }
    } finally {
      if (isCurrent()) setReconciling(false);
    }
  }

  const busy = acknowledgement.isPending || reconciling;
  const checking = !receiptQuery.isPaused && (
    reconciling || receiptQuery.isFetching || (!receiptQuery.isError && !receiptQuery.isFetchedAfterMount)
  );
  const hasReceiptResult = receiptQuery.isSuccess && receiptQuery.isFetchedAfterMount && receiptQuery.data !== undefined;
  const unavailable = receiptQuery.isPaused || (!checking && !hasReceiptResult);
  const receipt = !checking && !unavailable && !uncertain && !needsRecheck ? receiptQuery.data : null;
  const receiptAccessChanged = receiptQuery.isError && requiresOfferRecheck(receiptQuery.error);
  const canSave = checked && !busy && !checking && !unavailable && !uncertain && !needsRecheck && receiptQuery.data === null;

  async function save() {
    if (!canSave || writing.current || !isCurrent()) return;
    writing.current = true;
    setMessage(null);
    try {
      const result = await acknowledgement.mutateAsync({ ...target, acknowledged: true });
      if (!isCurrent()) return;
      utils.p2p.myCommunityFoodAcknowledgement.setData(target, result);
      setChecked(false);
      setUncertain(false);
    } catch (error) {
      if (!isCurrent()) return;
      if (requiresOfferRecheck(error)) {
        setChecked(false);
        setNeedsRecheck(true);
        setMessage("The offer information or your access has changed. Check the offer again before acknowledging it.");
      } else {
        setUncertain(true);
        await checkSavedAcknowledgement();
      }
    } finally {
      writing.current = false;
    }
  }

  return (
    <View className="mt-6 border-t border-border pt-4">
      <Text className="text-sm text-muted">
        DROPi has not certified food safety. Saving this acknowledgement does not reserve or purchase the offer.
      </Text>
      {receipt ? (
        <Text accessibilityLiveRegion="polite" className="mt-3 text-sm font-semibold text-foreground">
          Acknowledgement saved — {new Date(receipt.acknowledgedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.
        </Text>
      ) : needsRecheck || receiptAccessChanged ? (
        <>
          {receiptAccessChanged && <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-muted">This acknowledgement is unavailable for the current account. Check the offer again.</Text>}
          <TouchableOpacity accessibilityRole="button" className="mt-2 min-h-11 justify-center" onPress={onRecheck}>
            <Text className="font-semibold text-primary">Check offer again</Text>
          </TouchableOpacity>
        </>
      ) : checking ? (
        <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-muted">Checking your saved acknowledgement…</Text>
      ) : unavailable || uncertain ? (
        <>
          <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-muted">
            {receiptQuery.isPaused
              ? "Waiting for a connection to check your saved acknowledgement."
              : "Your saved acknowledgement could not be checked."}
          </Text>
          <TouchableOpacity accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} className="mt-2 min-h-11 justify-center" onPress={() => void checkSavedAcknowledgement()}>
            <Text className="font-semibold text-primary">Check saved acknowledgement</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityLabel={COMMUNITY_FOOD_ACKNOWLEDGEMENT_TEXT}
            accessibilityState={{ checked, disabled: busy }}
            aria-checked={checked}
            aria-disabled={busy}
            disabled={busy}
            onPress={() => setChecked((value) => !value)}
            className="mt-4 min-h-11 flex-row items-start gap-3 py-2"
          >
            <View style={{ width: 23, height: 23, borderRadius: 4, borderWidth: 2, borderColor: colors.primary, backgroundColor: checked ? colors.primary : "transparent", alignItems: "center", justifyContent: "center" }}>
              {checked && <Text style={{ color: "#ffffff", fontWeight: "700" }}>✓</Text>}
            </View>
            <Text className="flex-1 text-sm text-foreground">{COMMUNITY_FOOD_ACKNOWLEDGEMENT_TEXT}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave, busy }}
            disabled={!canSave}
            onPress={() => void save()}
            className="mt-3 min-h-11 items-center justify-center rounded-xl px-4 py-3"
            style={{ backgroundColor: colors.primary, opacity: canSave || busy ? 1 : 0.45 }}
          >
            <Text style={{ color: "#ffffff", fontWeight: "700" }}>{busy ? "Saving acknowledgement…" : "Save acknowledgement"}</Text>
          </TouchableOpacity>
        </>
      )}
      {message && <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-muted">{message}</Text>}
    </View>
  );
}
