"use client";

// Users panel: self-service passcode change only.

import { ChangePasscodeForm } from "./ChangePasscodeForm";

export function UsersClient() {
  return (
    <main className="mx-auto max-w-xl px-3 py-4">
      <h1 className="text-lg font-semibold">Users</h1>
      <p className="mt-1 text-muted">Change the passcode used to sign in.</p>
      <div className="mt-4">
        <ChangePasscodeForm />
      </div>
    </main>
  );
}
