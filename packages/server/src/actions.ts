/** Traduit une action de Claude Code en phrase lisible, et dit ce qu'elle risque. */
export interface Action {
  texte: string;
  /** Ce qui sera exécuté ou écrit, tel quel. */
  detail: string;
  /** Une action délicate demande un clic : la voix ne suffit pas. */
  delicate: boolean;
  /** Modifie un fichier : peut être accordée pour toute la tâche. */
  fichier: boolean;
}

const COMMANDES = new Set(['Bash', 'PowerShell']);
const FICHIERS = new Set(['Write', 'Edit', 'NotebookEdit']);
// Effacer, envoyer dehors, exécuter du code téléchargé, toucher au système ou aux droits.
const DELICAT = [
  /\b(rm|rmdir|rd|del|erase|ri|remove-item|clear-content|clear-recyclebin|shred|truncate|unlink)\b/i, /-delete\b|\s-exec\b/i,
  /\b(format|format-volume|diskpart|mkfs\S*|dd|cipher)\b/i, /\b(shutdown|reboot|stop-computer|restart-computer|taskkill|kill|pkill|stop-process|stop-service)\b/i,
  /\b(reg|regedit|setx|schtasks|sc|sc\.exe|bcdedit|net|netsh|icacls|takeown|chmod|chown|sudo|runas|su)\b/i, /\bHK(LM|CU|EY)/i,
  /\b(set-executionpolicy|set-itemproperty|new-itemproperty|register-scheduledtask|invoke-\w+|iex|iwr|irm|start-bitstransfer|send-mailmessage|encodedcommand)\b|\s-e(nc?|c)?\s/i,
  // Écraser, déplacer, ou lancer du code écrit dans la commande même.
  /(?<![>&\d])>(?![>&])\s*(?!\/dev\/null|\$null|nul\b)/i, /\b(mv|move|move-item|mi|ren|rename-item|out-file|set-content)\b/i, /\b(python3?|py|node|deno|bun|perl|ruby|php|cmd|powershell|pwsh|bash|sh)(\.exe)?\s+(-\S+\s+)*(-c|-e|-p|--eval|\/c|-command)\b/i,
  /\b(curl|wget|ssh|scp|sftp|ftp|rsync|nc|telnet|eval)\b/i, /\bgit\s+(\S+\s+)*?(push|reset|clean|checkout|restore|rebase|branch\s+-D|filter-\S+|stash)\b/i,
  /\b(npm|pnpm|yarn|pip3?|winget|choco|scoop|apt|apt-get|brew|cargo|npx|docker|gh|az|aws|gcloud)\b/i, /\|\s*(ba|z|k)?sh\b|\|\s*(pwsh|powershell|cmd)\b/i,
];
export const delicate = (commande: string) => DELICAT.some((r) => r.test(commande));

const court = (v: unknown, n = 4000) => { const t = String(v ?? ''); return t.length > n ? `${t.slice(0, n)}\n… ${t.length - n} caractères de plus` : t; };

export function decrire(outil: string, p: Record<string, unknown>): Action {
  const base = { detail: '', delicate: false, fichier: FICHIERS.has(outil) };
  const chemin = String(p.file_path ?? p.notebook_path ?? p.path ?? '');
  const nom = chemin.split(/[\\/]/).pop() ?? '';
  if (COMMANDES.has(outil)) {
    const c = String(p.command ?? '');
    return { ...base, texte: String(p.description || 'Lancer une commande').slice(0, 140), detail: court(c), delicate: delicate(c) || c.length > 600 };
  }
  switch (outil) {
    case 'Write': return { ...base, texte: `Écrire ${nom}`, detail: `${chemin}\n\n${court(p.content)}` };
    case 'Edit': return { ...base, texte: `Modifier ${nom}`, detail: `${chemin}\n\nAvant :\n${court(p.old_string, 1500)}\n\nAprès :\n${court(p.new_string, 1500)}` };
    case 'NotebookEdit': return { ...base, texte: `Modifier ${nom}`, detail: `${chemin}\n\n${court(p.new_source)}` };
    case 'Read': return { ...base, texte: `Lire ${nom}`, detail: chemin };
    case 'Glob': case 'Grep': return { ...base, texte: `Chercher « ${court(p.pattern, 60)} »`, detail: chemin };
    case 'WebSearch': return { ...base, texte: `Chercher sur le web « ${court(p.query, 80)} »` };
    case 'WebFetch': return { ...base, texte: 'Lire une page web', detail: court(p.url) };
    case 'Agent': case 'Task': return { ...base, texte: court(p.description, 100) || 'Confier une partie du travail' };
    case 'mcp__oblivion__wake': return { ...base, texte: 'Ouvrir la mémoire' };
    case 'mcp__oblivion__recall': return { ...base, texte: `Se souvenir : ${court(p.question, 90)}` };
    case 'mcp__oblivion__open': return { ...base, texte: 'Relire un souvenir' };
    case 'mcp__oblivion__remember': return { ...base, texte: 'Retenir' };
    case 'mcp__oblivion__connect': return { ...base, texte: 'Relier des souvenirs' };
    case 'mcp__oblivion__revise': return { ...base, texte: 'Mettre à jour un souvenir' };
    case 'mcp__oblivion__forget': return { ...base, texte: `Oublier ${court(p.id, 12)}`, detail: court(p.motif) };
    default: return { ...base, texte: `Utiliser ${outil}`, detail: court(JSON.stringify(p, null, 1)), delicate: true };
  }
}
/** Gestion interne de Claude Code, sans intérêt pour la personne. */
export const invisible = (outil: string) => /^(Todo|Task(Create|Update|List|Get|Output|Stop)|ToolSearch|EnterPlanMode|ExitPlanMode)/.test(outil);
