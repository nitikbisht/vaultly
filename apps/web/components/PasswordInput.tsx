"use client";
import { useState } from "react";

export function PasswordInput({ name = "password", label = "Password", minLength = 12, autoComplete = "new-password" }: {
  name?: string; label?: string; minLength?: number; autoComplete?: string;
}) {
  const [visible, setVisible] = useState(false);
  return <label className="field">
    <span>{label}</span>
    <div className="password-wrap">
      <input name={name} type={visible ? "text" : "password"} minLength={minLength} autoComplete={autoComplete} required />
      <button className="show-password" type="button" onClick={() => setVisible(v => !v)}>{visible ? "Hide" : "Show"}</button>
    </div>
    {minLength >= 12 && <small>Use at least 12 characters.</small>}
  </label>;
}
