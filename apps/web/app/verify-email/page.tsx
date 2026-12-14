import { AuthShell } from "@/components/AuthShell";
import { VerifyEmailAction } from "@/components/VerifyEmailAction";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <AuthShell title="Verify your email" subtitle="Confirm your email address to activate sign-in."><VerifyEmailAction token={token || ""} /></AuthShell>;
}
