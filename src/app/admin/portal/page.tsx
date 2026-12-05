import { Suspense } from "react";
import PortalContent from "./PortalContent";
import ManagementState from "../_components/ManagementState";

export default function ManagementPortalPage() {
  return <Suspense fallback={<ManagementState />}><PortalContent /></Suspense>;
}
