import {
  BusFront,
  CableCar,
  Footprints,
  Ship,
  TramFront,
  TrainFront,
  TrainTrack,
} from "lucide-react";
import type { Mode } from "@/lib/types";

export function ModeIcon({
  mode,
  className = "size-4",
  strokeWidth = 2,
}: {
  mode: Mode;
  className?: string;
  strokeWidth?: number;
}) {
  const props = { className, strokeWidth, "aria-hidden": true };
  switch (mode) {
    case "mrt":
      return <TrainFront {...props} />;
    case "lrt":
      return <TramFront {...props} />;
    case "monorail":
      return <CableCar {...props} />;
    case "ktm":
      return <TrainTrack {...props} />;
    case "erl":
      return <TrainFront {...props} />;
    case "ferry":
      return <Ship {...props} />;
    case "bus":
      return <BusFront {...props} />;
    default:
      return <Footprints {...props} />;
  }
}
