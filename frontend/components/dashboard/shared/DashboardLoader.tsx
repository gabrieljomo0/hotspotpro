import { TowerLoader } from "@/components/TowerLoader";

export function DashboardLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface">
      <TowerLoader size={72} showLabel />
    </div>
  );
}
