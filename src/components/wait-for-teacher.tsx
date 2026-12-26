"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Opens the test again by itself once the teacher has allowed it: the page then redirects. */
export function WaitForTeacher() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
