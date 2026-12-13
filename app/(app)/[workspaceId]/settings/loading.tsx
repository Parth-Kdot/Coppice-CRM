import { SettingsSkeleton } from "@/components/ledger/skeleton";

// Shown at once while Settings load: the members, the invite form, then the folded sections.
export default function SettingsLoading() {
  return <SettingsSkeleton />;
}
