/**
 * Under the "Final boarding chart" field: the recommended cutoff and, when the typed value is lower, a
 * non-blocking warning. Renders nothing when there is no advice (endpoint failed or still loading).
 */
import { Text } from "react-native";
import { Alert } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { CUTOFF_LOW_WARNING, cutoffAdviceHint, isBelowRecommended, type CutoffAdvice as Advice } from "../lib/cutoff";

export function CutoffAdvice({ advice, value }: { advice: Advice | null | undefined; value: string }) {
  const { colors } = useTheme();
  if (!advice) return null;
  return (
    <>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{cutoffAdviceHint(advice)}</Text>
      {isBelowRecommended(value, advice) ? <Alert tone="warning">{CUTOFF_LOW_WARNING}</Alert> : null}
    </>
  );
}
