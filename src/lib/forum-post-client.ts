// Browser-side helper for forum forms (start a thread, reply): sends the post with the people
// picked in the "Mention someone" box (src/components/ForumMentionPicker.astro). If the thread is
// private and someone mentioned can't read it, /api/forums answers 409; this shows the warning in
// the form with "Remove the mention" and "Post anyway". No SQL, no server code.

type Result = { ok: boolean; status: number; data: Record<string, any> };

function mentionIds(form: HTMLFormElement): number[] {
  try {
    return JSON.parse(form.querySelector<HTMLInputElement>("[data-mention-ids]")?.value || "[]");
  } catch {
    return [];
  }
}

/** Remove "@Name" (keeping the name as plain text) from the form's editor, and forget the pick. */
function removeMentions(form: HTMLFormElement, names: string[]) {
  const area = form.querySelector<HTMLElement>("[data-rte-area]");
  if (area) {
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      let text = node.data.replace(/\u00a0/g, " ");
      for (const name of names) text = text.split(`@${name}`).join(name);
      if (text !== node.data.replace(/\u00a0/g, " ")) node.data = text;
    }
    const field = form.querySelector<HTMLInputElement>("[data-rte-value]");
    if (field) field.value = area.innerHTML;
  }
  const ids = form.querySelector<HTMLInputElement>("[data-mention-ids]");
  const picker = form.querySelector<HTMLElement>("[data-forum-mentions]");
  if (ids && picker) {
    const people: { id: number; name: string }[] = JSON.parse(picker.dataset.people || "[]");
    const drop = new Set(people.filter((p) => names.includes(p.name)).map((p) => p.id));
    ids.value = JSON.stringify(mentionIds(form).filter((id) => !drop.has(id)));
  }
}

/**
 * POST to /api/forums with the form's mentions. Resolves with the final answer, or null if the
 * writer chose to remove the mention (they can then post again).
 */
export async function postForum(form: HTMLFormElement, payload: Record<string, unknown>): Promise<Result | null> {
  const send = async (confirmMentions: boolean): Promise<Result> => {
    const res = await fetch("/api/forums", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, mentions: mentionIds(form), confirmMentions }),
    });
    return { ok: res.ok, status: res.status, data: ((await res.json().catch(() => ({}))) as Record<string, any>) };
  };
  const first = await send(false);
  if (first.status !== 409 || !first.data.needsConfirm) return first;

  const box = form.querySelector<HTMLElement>("[data-mention-warning]");
  if (!box) return send(true);
  box.querySelector<HTMLElement>("[data-mention-warning-text]")!.textContent = first.data.error ?? "";
  box.hidden = false;
  const outsiders: string[] = first.data.outsiders ?? [];
  return new Promise((resolve) => {
    const remove = box.querySelector<HTMLButtonElement>("[data-mention-remove]")!;
    const confirm = box.querySelector<HTMLButtonElement>("[data-mention-confirm]")!;
    const done = () => {
      box.hidden = true;
      remove.onclick = null;
      confirm.onclick = null;
    };
    remove.onclick = () => {
      removeMentions(form, outsiders);
      done();
      resolve(null);
    };
    confirm.onclick = async () => {
      done();
      resolve(await send(true));
    };
  });
}
