import { isDeepStrictEqual } from "util";
import { StudioFlow } from "./studio-schemas";

const TWILIO_SID_REGEX = /\b[A-Z]{2}[0-9a-f]{32}\b/g;
const SID_PLACEHOLDER = "<SID>";

const maskSids = (value: unknown): unknown => {
  if (typeof value === "string") return value.replace(TWILIO_SID_REGEX, SID_PLACEHOLDER);
  if (Array.isArray(value)) return value.map(maskSids);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, maskSids(v)]));
  }
  return value;
};

const withoutLayout = (flow: StudioFlow): StudioFlow => ({
  ...flow,
  states: flow.states.map((state) => {
    const { offset, ...properties } = state.properties;
    return { ...state, properties };
  }),
});

const normaliseForComparison = (flow: StudioFlow) => maskSids(withoutLayout(flow));

/**
 * True when the flows differ only in widget layout (offset) or Twilio SIDs,
 * which vary per account and are resolved by name on deploy.
 */
export const hasOnlyLayoutOrSidChanges = (oldFlow: StudioFlow, newFlow: StudioFlow) =>
  isDeepStrictEqual(normaliseForComparison(oldFlow), normaliseForComparison(newFlow));
