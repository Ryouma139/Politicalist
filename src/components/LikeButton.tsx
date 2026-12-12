"use client";

import { useState, useTransition } from "react";
import { toggleLike } from "@/app/actions";
import { formatCount } from "@/lib/format";
import { LoginLink } from "./LoginPrompt";

export function LikeButton({
  workId,
  initialLiked,
  initialLikes,
  loggedIn,
}: {
  workId: string;
  initialLiked: boolean;
  initialLikes: number;
  loggedIn: boolean;
}) {
  const [liked, setLiked] = useState(initialLiked);
  const [likes, setLikes] = useState(initialLikes);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!loggedIn) {
    return (
      <div className="like-box">
        <LoginLink className="btn btn-outline like-btn">♡ いいね {formatCount(likes)}</LoginLink>
        <span className="muted small">いいねするにはログインが必要です</span>
      </div>
    );
  }

  return (
    <div className="like-box">
      <button
        type="button"
        className={`btn like-btn ${liked ? "btn-primary" : "btn-outline"}`}
        aria-pressed={liked}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await toggleLike(workId);
            if (res.ok) {
              setLiked(res.liked);
              setLikes(res.likes);
              setError(null);
            } else setError(res.message);
          })
        }
      >
        {liked ? "♥ いいね済み" : "♡ いいね"} {formatCount(likes)}
      </button>
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}
