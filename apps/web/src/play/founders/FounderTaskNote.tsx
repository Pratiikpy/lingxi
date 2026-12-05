/**
 * On the home screen, while a pet hatched from a founder egg is kept on X Layer from it (afterHatch.ts): that the
 * wallet is open, then that it is done, or why it did not happen and where to try again. Its words are the founder
 * screens' own (founderWords.ts).
 */
import { useEffect } from "react";
import { useLang } from "../../i18n";
import { useFounderMarks } from "../../game/founderMarks";
import type { FounderProblem } from "../../game/founderProblem";
import { PROBLEMS, problemText } from "./founderWords";
import { zhText } from "../../i18n/spaced";

/** A problem named by the chain store (a founder refusal, the wallet's own words, or a code) in the founder words. */
export function asProblem(said: string | undefined): FounderProblem {
  if (said && (PROBLEMS as string[]).includes(said)) return said as FounderProblem;
  if (said === "noAccount") return "noWallet";
  if (said && /User rejected|User denied|rejected the request|denied/i.test(said)) return "rejected";
  if (said && /insufficient funds/i.test(said)) return "notEnoughOkb";
  return "failed";
}

const DONE_SHOWN_MS = 8_000;

export function FounderTaskNote() {
  const lang = useLang((s) => s.lang) === "zh" ? "zh" : "en";
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const task = useFounderMarks((s) => s.task);
  useEffect(() => {
    if (task?.state !== "done") return;
    const t = setTimeout(() => useFounderMarks.setState({ task: null }), DONE_SHOWN_MS);
    return () => clearTimeout(t);
  }, [task]);
  if (!task) return null;
  return (
    <p className="founder-task" role={task.state === "failed" ? "alert" : "status"}>
      {task.state === "working"
        ? L(
            `Keeping ${task.name} on X Layer from founder egg #${task.egg}: confirm in your wallet.`,
            zhText`正在用创始蛋 #${task.egg} 把${task.name}存上 X Layer：请在钱包里确认。`,
          )
        : task.state === "pending"
          ? L(
              `${task.name}'s hatch from founder egg #${task.egg} was sent, and X Layer hasn't confirmed it yet. Lingxi keeps watching and finishes it the moment it lands; nothing will be sent twice.`,
              zhText`${task.name}从创始蛋 #${task.egg} 的孵化已经发出去了，但 X Layer 还没有确认。灵犀会一直留意，一确认就完成；不会再发第二次。`,
            )
          : task.state === "done"
            ? L(`${task.name} is founder #${task.egg}.`, zhText`${task.name}是创始 #${task.egg} 了。`)
            : `${problemText(asProblem(task.problem), lang)} ${L(
                "You can try again on the Pet page, under On X Layer.",
                "可以在宠物页的「链上」里再试一次。",
              )}`}
      {(task.state === "failed" || task.state === "pending") && (
        <button
          type="button"
          className="founder-task-x"
          aria-label={L("Close", "关闭")}
          onClick={() => useFounderMarks.setState({ task: null })}
        >
          ×
        </button>
      )}
    </p>
  );
}
