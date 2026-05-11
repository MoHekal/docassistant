"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();
  useEffect(() => { router.replace("/dashboard"); }, [router]);
  return (
    <div className="auth-page">
      <div className="loading-dots">
        <span /><span /><span />
      </div>
    </div>
  );
}
