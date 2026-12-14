import { AuthShell } from "@/components/AuthShell";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <AuthShell title="Choose a new password" subtitle="Your new account password must be at least 12 characters.">
    <ResetPasswordForm token={token || ""} />
  </AuthShell>;
}
