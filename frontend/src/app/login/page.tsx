import type { Metadata } from "next";
import LoginForm from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Log In | The Wheel Deal",
  description: "Log in to your The Wheel Deal account.",
  referrer: "no-referrer",
};

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--paper)] px-4 py-12">
      <LoginForm />
    </main>
  );
}