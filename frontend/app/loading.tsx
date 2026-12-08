import { TowerLoader } from "@/components/TowerLoader";

// Shown while a page is opening.
export default function Loading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <TowerLoader size={72} showLabel />
    </div>
  );
}
