import { Suspense } from "react";
import { aiCloudAvailable, demoFeatures } from "@/server/features";
import { Capture } from "./capture";

export default function Registro() {
  return (
    <Suspense>
      <Capture demo={demoFeatures()} photo={aiCloudAvailable()} />
    </Suspense>
  );
}
