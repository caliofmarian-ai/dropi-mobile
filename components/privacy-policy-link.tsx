import { Text } from "react-native";
import { ExternalLink } from "@/components/external-link";
import { getApiBaseUrl } from "@/constants/oauth";

export function PrivacyPolicyLink() {
  const base = getApiBaseUrl();
  if (!base) return null;
  const href = new URL("/privacy", base).href as `https://${string}` | `http://${string}`;
  return (
    <ExternalLink href={href} className="my-3" accessibilityLabel="Read the DROPi privacy policy">
      <Text className="text-primary underline">Read the DROPi privacy policy</Text>
    </ExternalLink>
  );
}
