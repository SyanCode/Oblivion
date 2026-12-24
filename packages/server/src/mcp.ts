import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { VERSION } from './chemins.js';
import { appeler, assurerServeur } from './client.js';
import { INSTRUCTIONS, OUTILS } from './outils.js';

/** Relais MCP en stdio : il déclare les outils et transmet chaque appel au serveur unique. */
export function lancerMcp(): void {
  // Claude Code donne son identifiant de session : le hook de démarrage et les outils comptent alors ensemble.
  const session = process.env.CLAUDE_CODE_SESSION_ID || randomUUID();
  // Démarre le serveur pendant que Claude se connecte, pour que le premier recall soit rapide.
  void assurerServeur().catch(() => undefined);
  serveStdio(() => {
    const s = new McpServer({ name: 'oblivion', title: 'Oblivion', version: VERSION }, { instructions: INSTRUCTIONS });
    for (const [nom, o] of Object.entries(OUTILS)) {
      s.registerTool(nom, {
        title: o.titre, description: o.description, inputSchema: o.entree,
        annotations: { readOnlyHint: o.lecture, destructiveHint: !!o.destructif, openWorldHint: false },
        // Ces outils doivent rester visibles sans recherche préalable dans Claude Code.
        ...(['wake', 'recall', 'remember', 'revise'].includes(nom) ? { _meta: { 'anthropic/alwaysLoad': true } } : {}),
      }, async (p: Record<string, unknown>) => {
        try {
          const r = await appeler(nom, { session, client: s.server.getClientVersion()?.name }, p);
          return { content: [{ type: 'text' as const, text: r.texte }] };
        } catch (e) {
          return { isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }] };
        }
      });
    }
    return s;
  });
}
