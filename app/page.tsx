import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/access";
import HomePage from "./HomePage";

export default async function Page() {
  if (await getCurrentUser()) redirect("/dashboard/groups");

  return <HomePage />;
}
