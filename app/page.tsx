import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/access";
import { demoEnabled } from "@/lib/demo";
import HomePage from "./HomePage";

export default async function Page() {
  if (await getCurrentUser()) redirect("/dashboard/groups");

  return <HomePage demoEnabled={demoEnabled()} />;
}
