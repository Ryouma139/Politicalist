"use client";

import { useState, useTransition } from "react";
import { toggleFollow } from "@/app/actions";
import { LoginLink } from "./LoginPrompt";

export function FollowButton({
  creatorId,
  initialFollowing,
  loggedIn,
}: {
  creatorId: string;
  initialFollowing: boolean;
  loggedIn: boolean;
}) {
  const [on, setOn] = useState(initialFollowing);
  const [pending, startTransition] = useTransition();

  if (!loggedIn) {
    return <LoginLink className="btn-follow">フォロー</LoginLink>;
  }

  return (
    <button
      type="button"
      className={`btn-follow${on ? " on" : ""}`}
      aria-pressed={on}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await toggleFollow(creatorId);
          if (res.ok) setOn(res.following);
        })
      }
    >
      {on ? "フォロー中" : "フォロー"}
    </button>
  );
}
