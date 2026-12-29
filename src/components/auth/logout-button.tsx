"use client";

import { logoutAction } from "@/app/login/actions";
import { Button } from "@/components/ui/button";

const ASSISTANT_STORAGE_PREFIX = "stockflow:assistant:";

function clearAssistantStorage() {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(ASSISTANT_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors (e.g., private browsing or disabled storage)
  }
}

export function LogoutButton() {
  return (
    <form action={logoutAction} onSubmit={clearAssistantStorage}>
      <Button type="submit" variant="outline" size="sm">
        Sign out
      </Button>
    </form>
  );
}
