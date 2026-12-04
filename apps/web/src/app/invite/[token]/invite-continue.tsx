"use client";
import { Button } from "@bookdemics/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PhoneSignIn } from "@/components/phone-sign-in";
import { acceptInviteAction } from "@/app/school/actions";

/** Signed in → one button. Signed out → phone sign-in, then accept and go straight to the request. */
export function InviteContinue({ token, needsSignIn = false, defaultPhone = "" }: { token: string; needsSignIn?: boolean; defaultPhone?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  if (needsSignIn) return <PhoneSignIn defaultPhone={defaultPhone} onSignedIn={() => acceptInviteAction(token)} />;
  return (
    <Button
      className="mt-3 w-full"
      pending={pending}
      onClick={async () => {
        setPending(true);
        const to = await acceptInviteAction(token);
        router.push(to);
        router.refresh();
      }}
    >
      Open the list
    </Button>
  );
}
