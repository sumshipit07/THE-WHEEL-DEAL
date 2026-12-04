import type { Metadata } from "next";
import SignupForm from "@/components/auth/SignupForm";

export const metadata: Metadata = {
  title: "Sign Up | The Wheel Deal",
  description: "Create your The Wheel Deal account to rent vehicles, list your own, or both.",
};

export default function SignupPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--paper)] px-4 py-12">
      <SignupForm />
    </main>
  );
}