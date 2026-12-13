import { Suspense } from "react";
import { demoFeatures } from "@/server/features";
import { Capture } from "./capture";

export default function Registro() {
  return (
    <Suspense>
      <Capture demo={demoFeatures()} />
    </Suspense>
  );
}
