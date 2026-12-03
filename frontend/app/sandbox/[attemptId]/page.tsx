"use client";

import { useParams } from "next/navigation";
import { Workspace } from "@/components/Workspace";

export default function SandboxPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  return <Workspace attemptId={attemptId} />;
}
