// Tient le rôle de l'API de Claude pendant les essais : aucun compte, aucune requête vers l'extérieur.
import { createServer } from 'node:http';
import { join } from 'node:path';

export function fauxClaude(dossier) {
  const vus = { outils: [], erreurs: [], demandes: [] };
  const s = createServer(async (q, r) => {
    let corps = ''; for await (const m of q) corps += m;
    if (!q.url.startsWith('/v1/messages') || q.url.includes('count_tokens')) return r.writeHead(q.url.includes('count_tokens') ? 200 : 404, { 'content-type': 'application/json' }).end('{"input_tokens":1}');
    const b = JSON.parse(corps), depuis = b.messages.slice(b.messages.findLastIndex((m) => m.role === 'assistant') + 1);
    const blocs = depuis.flatMap((m) => typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content);
    const texte = blocs.map((x) => x.text ?? '').join(' '), noms = (b.tools ?? []).map((t) => t.name), retour = blocs.find((x) => x.type === 'tool_result');
    if (noms.length) { vus.outils = noms; vus.demandes.push(depuis.map((m) => `${m.role}:${JSON.stringify(m.content).slice(-90)}`).join(' + ')); }
    if (retour?.is_error) vus.erreurs.push(JSON.stringify(retour.content).slice(0, 400));
    const shell = noms.includes('PowerShell') ? 'PowerShell' : 'Bash';
    let bloc = { type: 'text', text: retour ? 'C’est fait. Le fichier est prêt.' : 'Bonjour.' };
    if (!retour && noms.length && texte.includes('ESSAI-FICHIER')) bloc = { type: 'tool_use', id: 'toolu_f' + Date.now(), name: 'Write', input: { file_path: join(dossier, 'courses.txt'), content: 'lait\npain\n' } };
    if (!retour && noms.length && texte.includes('ESSAI-COMMANDE')) bloc = { type: 'tool_use', id: 'toolu_c' + Date.now(), name: shell, input: { command: 'mkdir photos', description: 'Créer le dossier photos' } };
    const msg = { id: 'msg_' + Date.now(), type: 'message', role: 'assistant', model: b.model, stop_reason: bloc.type === 'text' ? 'end_turn' : 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
    if (!b.stream) return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...msg, content: [bloc] }));
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    const dire = (type, o) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
    dire('message_start', { message: { ...msg, content: [], stop_reason: null } });
    dire('content_block_start', { index: 0, content_block: bloc.type === 'text' ? { type: 'text', text: '' } : { ...bloc, input: {} } });
    dire('content_block_delta', { index: 0, delta: bloc.type === 'text' ? { type: 'text_delta', text: bloc.text } : { type: 'input_json_delta', partial_json: JSON.stringify(bloc.input) } });
    dire('content_block_stop', { index: 0 });
    dire('message_delta', { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: 1 } });
    dire('message_stop', {}); r.end();
  });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}`, vus, fermer: () => s.close() })));
}
