/** Client-side org affiliation search + create dialog (Apply + Profile). */

export type OrgOption = { id: number; name: string };
export type Affiliation = { organization_id: number; name: string; relationship: string };

export function normalizeOrgQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) matrix[i][0] = i;
  for (let j = 0; j < cols; j++) matrix[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }
  return matrix[a.length][b.length];
}

export function scoreOrgMatch(query: string, name: string): number {
  const q = normalizeOrgQuery(query);
  const n = normalizeOrgQuery(name);
  if (!q) return 0;
  if (n === q) return 1000;
  if (n.startsWith(q)) return 900 - Math.min(n.length - q.length, 50);
  if (n.includes(q)) return 700 - Math.min(n.indexOf(q), 50);

  const qTokens = q.split(" ").filter(Boolean);
  const nTokens = n.split(" ").filter(Boolean);
  let tokenHits = 0;
  for (const qt of qTokens) {
    if (nTokens.some((nt) => nt.startsWith(qt) || qt.startsWith(nt) || levenshtein(qt, nt) <= 1)) {
      tokenHits += 1;
    }
  }
  if (tokenHits) return 400 + tokenHits * 80;

  const dist = levenshtein(q, n);
  const maxLen = Math.max(q.length, n.length);
  if (maxLen && dist / maxLen <= 0.35) return 300 - dist * 10;
  if (maxLen && dist <= 3) return 200 - dist * 20;
  return -1;
}

export function searchOrganizations(orgs: OrgOption[], query: string, limit = 8): OrgOption[] {
  const scored = orgs
    .map((org) => ({ org, score: scoreOrgMatch(query, org.name) }))
    .filter((row) => row.score >= 0)
    .sort((a, b) => b.score - a.score || a.org.name.localeCompare(b.org.name));
  return scored.slice(0, limit).map((row) => row.org);
}

export async function shrinkImageFile(file: File, maxDataUrl = 24000): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
  if (dataUrl.length > maxDataUrl) return null;
  return dataUrl;
}

export type OrgAffiliationsController = {
  getAffiliations: () => Affiliation[];
  addOrganizationToCatalog: (org: OrgOption) => void;
};

export function mountOrgAffiliations(opts: {
  listEl: HTMLElement;
  searchRoot: HTMLElement;
  organizations: OrgOption[];
  initial?: Affiliation[];
  dialog: HTMLDialogElement;
  form: HTMLFormElement;
  statusEl: HTMLElement | null;
  openBtn: HTMLButtonElement | null;
  cancelBtn: HTMLButtonElement | null;
  addAnotherBtn: HTMLButtonElement | null;
  getTurnstileToken?: () => string;
  resetTurnstile?: () => void;
}): OrgAffiliationsController {
  const affiliations: Affiliation[] = [];
  let organizations = [...opts.organizations];
  let searchOpen = true;
  const searchInput = opts.searchRoot.querySelector<HTMLInputElement>("[data-org-search]")!;
  const resultsEl = opts.searchRoot.querySelector<HTMLElement>("[data-org-results]")!;

  function syncChrome() {
    const hasAffiliations = affiliations.length > 0;
    opts.searchRoot.hidden = !searchOpen;
    if (opts.addAnotherBtn) {
      opts.addAnotherBtn.hidden = !(hasAffiliations && !searchOpen);
    }
    if (!searchOpen) {
      resultsEl.hidden = true;
    }
  }

  function hideSearchAfterPick() {
    searchInput.value = "";
    resultsEl.hidden = true;
    searchOpen = false;
    syncChrome();
  }

  function renderAffiliations() {
    opts.listEl.innerHTML = "";
    for (const row of affiliations) {
      const wrap = document.createElement("div");
      wrap.className = "affiliation-row";
      wrap.innerHTML = `
        <div class="affiliation-row__top">
          <strong></strong>
          <button class="btn btn--ghost" type="button" data-remove>Remove</button>
        </div>
        <label>
          Role / connection to organization
          <input type="text" data-relationship maxlength="200" placeholder="e.g. employee, board member, partner, contractor" />
        </label>
      `;
      wrap.querySelector("strong")!.textContent = row.name;
      const rel = wrap.querySelector<HTMLInputElement>("[data-relationship]")!;
      rel.value = row.relationship;
      rel.addEventListener("input", () => {
        row.relationship = rel.value;
      });
      wrap.querySelector<HTMLButtonElement>("[data-remove]")!.addEventListener("click", () => {
        const idx = affiliations.findIndex((a) => a.organization_id === row.organization_id);
        if (idx >= 0) affiliations.splice(idx, 1);
        renderAffiliations();
        if (!affiliations.length) {
          searchOpen = true;
        }
        syncChrome();
      });
      opts.listEl.appendChild(wrap);
    }
    syncChrome();
  }

  function addAffiliation(organization_id: number, name: string, relationship = "") {
    if (affiliations.some((a) => a.organization_id === organization_id)) {
      hideSearchAfterPick();
      return;
    }
    affiliations.push({ organization_id, name, relationship });
    renderAffiliations();
    hideSearchAfterPick();
  }

  function appendCreateOption(query: string) {
    const createBtn = document.createElement("button");
    createBtn.type = "button";
    createBtn.className = "org-search__hit org-search__hit--create";
    createBtn.textContent = `Add “${query}” as a new organization`;
    createBtn.addEventListener("click", () => openCreateDialog(query));
    resultsEl.appendChild(createBtn);
  }

  function renderResults(query: string) {
    resultsEl.innerHTML = "";
    const q = query.trim();
    if (!q) {
      resultsEl.hidden = true;
      return;
    }
    const hits = searchOrganizations(organizations, q).filter(
      (org) => !affiliations.some((a) => a.organization_id === org.id),
    );
    resultsEl.hidden = false;
    for (const org of hits) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "org-search__hit";
      btn.textContent = org.name;
      btn.addEventListener("click", () => {
        addAffiliation(org.id, org.name);
      });
      resultsEl.appendChild(btn);
    }
    appendCreateOption(q);
  }

  for (const row of opts.initial ?? []) {
    if (affiliations.some((a) => a.organization_id === row.organization_id)) continue;
    affiliations.push({
      organization_id: row.organization_id,
      name: row.name,
      relationship: row.relationship || "",
    });
  }
  if (affiliations.length) {
    searchOpen = false;
  }
  renderAffiliations();

  searchInput.addEventListener("input", () => renderResults(searchInput.value));
  searchInput.addEventListener("focus", () => {
    if (searchInput.value.trim()) renderResults(searchInput.value);
  });
  searchInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    const hits = searchOrganizations(organizations, q).filter(
      (org) => !affiliations.some((a) => a.organization_id === org.id),
    );
    const exact = hits.find((org) => org.name.toLowerCase() === q.toLowerCase());
    if (exact) {
      addAffiliation(exact.id, exact.name);
      return;
    }
    openCreateDialog(q);
  });
  document.addEventListener("click", (event) => {
    if (!opts.searchRoot.contains(event.target as Node)) resultsEl.hidden = true;
  });

  function openCreateDialog(prefillName = "") {
    opts.form.reset();
    const nameField = opts.form.querySelector<HTMLInputElement>('input[name="org_name"]');
    if (nameField && prefillName) nameField.value = prefillName;
    const avatarHidden = opts.form.querySelector<HTMLInputElement>("#org_avatar_url");
    if (avatarHidden) avatarHidden.value = "";
    const preview = opts.form.querySelector<HTMLImageElement>("#org-avatar-preview");
    if (preview) {
      preview.hidden = true;
      preview.removeAttribute("src");
    }
    const exclude = opts.form.querySelector<HTMLInputElement>('input[name="org_exclude_directory"]');
    if (exclude) exclude.checked = false;
    if (opts.statusEl) opts.statusEl.textContent = "";
    opts.dialog.showModal();
  }

  opts.openBtn?.addEventListener("click", () => openCreateDialog(searchInput.value.trim()));
  opts.addAnotherBtn?.addEventListener("click", () => {
    searchOpen = true;
    syncChrome();
    searchInput.focus();
    searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  opts.cancelBtn?.addEventListener("click", () => opts.dialog.close());

  const orgFile = opts.form.querySelector<HTMLInputElement>("#org-avatar-file");
  orgFile?.addEventListener("change", async () => {
    const file = orgFile.files?.[0];
    if (!file) return;
    const dataUrl = await shrinkImageFile(file);
    const avatarHidden = opts.form.querySelector<HTMLInputElement>("#org_avatar_url");
    const preview = opts.form.querySelector<HTMLImageElement>("#org-avatar-preview");
    if (!dataUrl) {
      if (opts.statusEl) opts.statusEl.textContent = "That logo is still too large after shrinking. Try a simpler image.";
      return;
    }
    if (avatarHidden) avatarHidden.value = dataUrl;
    if (preview) {
      preview.hidden = false;
      preview.src = dataUrl;
    }
  });

  opts.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = new FormData(opts.form);
    const name = String(fields.get("org_name") || "").trim();
    if (!name) {
      if (opts.statusEl) opts.statusEl.textContent = "Organization name is required.";
      return;
    }
    if (opts.statusEl) opts.statusEl.textContent = "Saving…";
    const excludeDirectory =
      opts.form.querySelector<HTMLInputElement>('input[name="org_exclude_directory"]')?.checked === true;
    const res = await fetch("/api/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        website: fields.get("org_website"),
        description: fields.get("org_description"),
        avatar_url: fields.get("org_avatar_url") || "",
        exclude_from_directory: excludeDirectory,
        turnstileToken: opts.getTurnstileToken?.() || "",
      }),
    });
    opts.resetTurnstile?.();
    const data = await res.json();
    if (!res.ok) {
      if (opts.statusEl) opts.statusEl.textContent = data.error ?? "Could not save the organization.";
      return;
    }
    const org = data.organization as { id: number; name: string };
    if (!organizations.some((o) => o.id === org.id)) {
      organizations = [...organizations, org].sort((a, b) => a.name.localeCompare(b.name));
    }
    addAffiliation(org.id, org.name);
    opts.dialog.close();
  });

  return {
    getAffiliations: () => affiliations.map((a) => ({ ...a })),
    addOrganizationToCatalog: (org) => {
      if (!organizations.some((o) => o.id === org.id)) {
        organizations = [...organizations, org].sort((a, b) => a.name.localeCompare(b.name));
      }
    },
  };
}
