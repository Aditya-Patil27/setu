'use client';

import type { ReactNode } from 'react';

/** A submit button that asks first. Revoking consent is not undone by a re-grant. */
export function ConfirmButton({ message, children }: { message: string; children: ReactNode }) {
  return (
    <button
      type="submit"
      className="btn danger small"
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
