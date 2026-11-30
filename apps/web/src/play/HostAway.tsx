/**
 * P12: visiting a friend's home while the friend is not there (they are offline, or the link leads nowhere: an id is
 * made in the friend's browser, so no server can tell a real one from a wrong one) showed only an empty "A friend's
 * home", with nothing to say why no one came. Once the live room has answered and a few seconds have passed without the
 * home's owner, the room says so plainly, and how they come back. It goes the moment they arrive.
 */
import { useEffect, useState } from "react";
import { useLive, visitingFrom } from "../game/live";
import { useLang } from "../i18n";

/** How long the owner's pet has to arrive before the room says they are away. */
const GRACE_MS = 4_000;

export function HostAway() {
  const zh = useLang((s) => s.lang) === "zh";
  const space = useLive((s) => s.space);
  const on = useLive((s) => s.status === "on");
  // a friend's home is reached only by its visit link; its owner is the one the link names
  const host = visitingFrom();
  const away = useLive((s) => !!host && space === `home:${host}` && !s.members[host]);
  // the situation that is waited on: the home and whether its owner is missing; a new one starts its own wait
  const waiting = on && away ? space : null;
  const [waitedFor, setWaitedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setWaitedFor(waiting), GRACE_MS);
    return () => clearTimeout(t);
  }, [waiting]);
  if (!waiting || waitedFor !== waiting) return null;
  return (
    <p className="host-away" role="status">
      {zh
        ? "朋友现在不在家。他们一打开游戏，宠物就会回来；你可以先在这里等。"
        : "Your friend isn't home right now. Their pet comes back when they open the game; you can wait here."}
    </p>
  );
}
