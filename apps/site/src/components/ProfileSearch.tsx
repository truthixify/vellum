import { isDidCkb } from "@ckb-ccc/did-ckb";
import { Button } from "@vellum/ui";
import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { profilePath } from "../lib/profile-route";

export function ProfileSearch({ label = "did:ckb identifier" }: { label?: string }) {
  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const did = value.trim();
    if (!isDidCkb(did)) {
      setMessage("Enter a complete did:ckb identifier.");
      return;
    }
    window.location.assign(profilePath(did));
  }

  return (
    <form className="profile-lookup__form" onSubmit={submit} noValidate>
      <label htmlFor="profile-did">{label}</label>
      <div>
        <input
          id="profile-did"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (message) setMessage("");
          }}
          placeholder="did:ckb:..."
          autoComplete="off"
          spellCheck={false}
          aria-invalid={message ? "true" : undefined}
          aria-describedby={message ? "profile-did-error" : undefined}
        />
        <Button type="submit" variant="primary">
          <Search size={15} aria-hidden="true" /> View profile
        </Button>
      </div>
      {message && (
        <small role="alert" id="profile-did-error">
          {message}
        </small>
      )}
    </form>
  );
}
