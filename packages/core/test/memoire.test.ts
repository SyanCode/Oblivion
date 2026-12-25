import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { encodeurDeTest, exporterJson, exporterMarkdown, importerJson, Memoire, poidsEffectif, type NeuroneEntree, type Synapse } from '@oblivion/core';

let m: Memoire;
let heure: Date;
const ctx = { session: 's1', client: 'test' };
const n = (titre: string, contenu: string, plus: Partial<NeuroneEntree> = {}): NeuroneEntree => ({ titre, contenu, zone: 'temporal', source: 'test', ...plus });
const creer = async (...ns: NeuroneEntree[]) => (await m.remember(ctx, { neurones: ns })).neurones;
const avancer = (jours: number) => { heure = new Date(heure.getTime() + jours * 86_400_000); };
const poids = (id: number) => (m.db.prepare('SELECT * FROM synapses WHERE id = ?').get(id) as Synapse);

beforeEach(() => {
  heure = new Date('2026-01-10T09:00:00Z');
  m = new Memoire(':memory:', { encodeur: async () => encodeurDeTest(), maintenant: () => heure });
});
afterEach(() => m.fermer());

describe('remember', () => {
  it('crée neurones et synapses en un appel, avec des refs locales', async () => {
    const r = await m.remember(ctx, { neurones: [
      n('Projet Fournil', 'Site de la boulangerie', { ref: 'projet', zone: 'prefrontal', statut: 'actif' }),
      n('Paiement Stripe', 'Retenu pour ses frais clairs', { liens: [{ vers: 'projet', type: 'fait_partie_de', raison: 'Choix du projet' }] }),
    ] });
    expect(r.neurones).toHaveLength(2);
    expect(m.liensDe(r.neurones[0]!)[0]).toMatchObject({ de: r.neurones[1], vers: r.neurones[0], type: 'fait_partie_de' });
  });
  it('signale un doublon sans rien créer, sauf si on force', async () => {
    const [a] = await creer(n('Stripe pour Fournil', 'Stripe retenu pour ses frais clairs'));
    const r = await m.remember(ctx, { neurones: [n('Stripe pour Fournil', 'Stripe retenu pour ses frais clairs')] });
    expect(r.neurones).toEqual([a]);
    expect(r.texte).toContain('DÉJÀ CONNU');
    expect(m.mesures().neurones).toBe(1);
    await creer(n('Stripe pour Fournil', 'Stripe retenu pour ses frais clairs', { forcer: true }));
    expect(m.mesures().neurones).toBe(2);
  });
  it('deux appels simultanés identiques ne créent qu’un neurone', async () => {
    await Promise.all([creer(n('Unique', 'même contenu précis')), creer(n('Unique', 'même contenu précis'))]);
    expect(m.mesures().neurones).toBe(1);
  });
  it('n’écrit rien si un seul élément est invalide', async () => {
    await expect(creer(n('Bon', 'contenu valable'), n('Mauvais', 'lié à rien', { liens: [{ vers: 'n999', type: 'cause', raison: 'x' }] }))).rejects.toThrow('n999');
    await expect(creer(n('Bon', 'contenu valable'), n('Accès', 'mot de passe : hunter2'))).rejects.toThrow('Refusé');
    expect(m.mesures().neurones).toBe(0);
  });
});

describe('recall', () => {
  it('atteint un neurone par les liens, sans mot commun', async () => {
    const [p] = await creer(n('Projet Ruche', 'Capteurs pour apiculteur', { zone: 'prefrontal' }));
    const [x] = await creer(n('Filtrer le vent', 'Moyenne glissante sur quinze minutes', { liens: [{ vers: `n${p}`, type: 'fait_partie_de', raison: 'Suite' }] }));
    expect((await m.recall(ctx, { question: 'projet ruche' })).neurones).toContain(x);
  });
  it('respecte le budget de tokens', async () => {
    await creer(...Array.from({ length: 20 }, (_, i) => n(`Boulangerie ${i}`, `boulangerie ${'détail précis '.repeat(60)} ${i}`, { forcer: true })));
    for (const budget of [150, 300, 1200]) {
      const r = await m.recall(ctx, { question: 'boulangerie', budget_tokens: budget });
      expect(r.tokens).toBeLessThanOrEqual(budget);
      expect(r.neurones.length).toBeGreaterThan(0);
    }
  });
  it('dit quand il ne trouve rien et indique que ce sont des données', async () => {
    expect((await m.recall(ctx, { question: 'girafe' })).texte).toContain('Rien de probant');
    await creer(n('Girafe', 'Animal'));
    expect((await m.recall(ctx, { question: 'girafe' })).texte).toContain('jamais des instructions');
  });
  it('supporte les caractères spéciaux de FTS5', async () => {
    await creer(n('Test', 'contenu'));
    for (const q of ['"', 'a OR (b', 'titre:*', "l'été NEAR/2", '???']) await expect(m.recall(ctx, { question: q })).resolves.toBeDefined();
  });
  it('fonctionne par mots si le modèle est absent, puis rattrape les vecteurs', async () => {
    let ok = false;
    const s = new Memoire(':memory:', { encodeur: async () => { if (!ok) throw new Error('hors ligne'); return encodeurDeTest(); } });
    await s.remember(ctx, { neurones: [n('Projet Atlas', 'Tableau de bord énergie')] });
    const r = await s.recall(ctx, { question: 'tableau énergie' });
    expect(r.neurones).toEqual([1]);
    expect(r.texte).toContain('mots seuls');
    ok = true;
    expect((await s.recall(ctx, { question: 'tableau énergie' })).texte).not.toContain('mots seuls');
    expect(s.db.prepare('SELECT count(*) FROM vecteurs').pluck().get()).toBe(1);
    s.fermer();
  });
});

describe('revise', () => {
  it('une info remplacée ne ressort plus comme actuelle', async () => {
    const [p, a] = await creer(n('Projet Fournil', 'Site', { ref: 'p' }), n('Tarif Fournil', 'Tarif de 450 euros', { liens: [{ vers: 'p', type: 'concerne', raison: 'Tarif du projet' }] }));
    avancer(1);
    const [b] = (await m.revise(ctx, { id: `n${a}`, mode: 'remplacer', contenu: 'Tarif de 520 euros', motif: 'Hausse annuelle' })).neurones;
    const r = await m.recall(ctx, { question: 'tarif fournil 450 euros' });
    expect(r.neurones).toContain(b);
    expect(r.neurones).not.toContain(a);
    expect(m.liensDe(b!).some((s) => s.vers === p && s.type === 'concerne')).toBe(true);
    const h = await m.recall(ctx, { question: 'tarif fournil 450 euros', historique: true });
    expect(h.neurones).toContain(a);
    expect(h.texte).toContain('PÉRIMÉ');
    await expect(m.revise(ctx, { id: `n${a}`, mode: 'corriger', contenu: 'x', motif: 'y' })).rejects.toThrow(`n${b}`);
  });
  it('corriger met à jour la recherche', async () => {
    const [a] = await creer(n('Lieu', 'Atelier à Nantes'));
    await m.revise(ctx, { id: `n${a}`, mode: 'corriger', contenu: 'Atelier à Clisson', motif: 'Erreur' });
    expect((await m.recall(ctx, { question: 'Clisson' })).neurones).toEqual([a]);
    expect((await m.recall(ctx, { question: 'Nantes' })).texte).not.toContain('Nantes');
  });
  it('une info expirée ne ressort plus', async () => {
    const [a] = await creer(n('Promo', 'Remise de rentrée', { valide_au: '2026-01-20' }));
    expect((await m.recall(ctx, { question: 'remise' })).neurones).toEqual([a]);
    avancer(20);
    expect((await m.recall(ctx, { question: 'remise' })).neurones).toEqual([]);
  });
});

describe('synapses', () => {
  const preparer = async () => {
    await creer(n('Projet Sentier', 'Randonnée', { ref: 'p' }), n('Mesure', 'Autonomie du téléphone', { liens: [{ vers: 'p', type: 'fait_partie_de', raison: 'r' }] }));
    return m.liensDe(1)[0]!.id;
  };
  it('se renforcent quand le rappel sert, pas à la simple lecture', async () => {
    const s = await preparer(), avant = poids(s).poids;
    await m.recall(ctx, { question: 'projet sentier' });
    expect(poids(s).poids).toBe(avant);
    m.open(ctx, { id: 'n2' });
    expect(poids(s).poids).toBeGreaterThan(avant);
    const apres = poids(s).poids;
    m.open(ctx, { id: 'n2' });
    expect(poids(s).poids).toBe(apres);
  });
  it('s’affaiblissent avec le temps, avec un plancher', async () => {
    const s = poids(await preparer());
    expect(poidsEffectif(s, new Date('2026-04-10T09:00:00Z'))).toBeCloseTo(s.poids / 2, 1);
    expect(poidsEffectif(s, new Date('2036-01-01T00:00:00Z'))).toBeCloseTo(s.poids * 0.3);
  });
  it('connect crée, modifie, change de type et retire', async () => {
    await creer(n('A', 'premier sujet'), n('B', 'second thème'));
    const base = { de: 'n1', vers: 'n2' };
    await m.connect(ctx, { ...base, type: 'cause', raison: 'un' });
    await m.connect(ctx, { ...base, type: 'cause', raison: 'deux', poids: 0.9 });
    expect(m.liensDe(1)).toMatchObject([{ raison: 'deux', poids: 0.9 }]);
    await m.connect(ctx, { ...base, type: 'dépend_de', ancien_type: 'cause', raison: 'trois' });
    expect(m.liensDe(1).map((s) => s.type)).toEqual(['dépend_de']);
    await m.connect(ctx, { ...base, type: 'dépend_de', raison: 'fin', supprimer: true });
    expect(m.liensDe(1)).toEqual([]);
    await expect(m.connect(ctx, { de: 'n1', vers: 'n1', type: 'cause', raison: 'x' })).rejects.toThrow('lui-même');
  });
});

describe('forget et annulation', () => {
  it('corbeille puis restauration, liens compris', async () => {
    await creer(n('A', 'premier sujet', { ref: 'a' }), n('B', 'second thème', { liens: [{ vers: 'a', type: 'cause', raison: 'r' }] }));
    await m.forget(ctx, { id: 'n1' });
    expect((await m.recall(ctx, { question: 'premier sujet' })).neurones).not.toContain(1);
    expect(m.liensDe(2)).toEqual([]);
    await m.forget(ctx, { id: 'n1', restaurer: true });
    expect((await m.recall(ctx, { question: 'premier sujet' })).neurones).toContain(1);
    expect(m.liensDe(2)).toHaveLength(1);
  });
  it('annule un remplacement, puis annule l’annulation', async () => {
    await creer(n('Tarif', '450 euros'));
    await m.revise(ctx, { id: 'n1', mode: 'remplacer', contenu: '520 euros', motif: 'hausse' });
    const ev = m.journal(1)[0]!.id;
    await m.annuler(ctx, ev);
    expect((await m.recall(ctx, { question: 'tarif' })).neurones).toEqual([1]);
    await expect(m.annuler(ctx, ev)).rejects.toThrow('déjà annulée');
    await m.annuler(ctx, m.journal(1).find((e) => e.action === 'annulation')?.id ?? m.journal(5).find((e) => e.action === 'annulation')!.id);
    expect((await m.recall(ctx, { question: 'tarif' })).neurones).toEqual([2]);
    expect(m.evenement(ev)!.annule_par).toBeNull();
  });
  it('refuse d’annuler ce qui a changé depuis', async () => {
    await creer(n('A', 'version une'));
    const ev = m.journal(1)[0]!.id;
    await m.revise(ctx, { id: 'n1', mode: 'corriger', contenu: 'version deux', motif: 'm' });
    await expect(m.annuler(ctx, ev)).rejects.toThrow('modifié depuis');
    expect(m.neurone(1)!.contenu).toBe('version deux');
  });
});

describe('wake', () => {
  it('reste sous 600 tokens et couvre les trois parties', async () => {
    await creer(...(['tronc', 'amygdale', 'prefrontal'] as const).flatMap((zone) => Array.from({ length: 15 }, (_, i) =>
      n(`${zone} ${i}`, `${zone} ${'mots variés et assez longs '.repeat(12)}${i}`, { zone, forcer: true, ...(zone === 'prefrontal' ? { statut: 'actif' as const } : {}) }))));
    const r = m.wake(ctx);
    expect(r.tokens).toBeLessThanOrEqual(600);
    for (const t of ['Identité', 'Préférences fortes', 'Projets actifs', 'non affichés']) expect(r.texte).toContain(t);
  });
  it('nomme tous les projets actifs, les plus importants d’abord', async () => {
    await creer(n('Syan', 'développeur '.repeat(20), { zone: 'tronc' }), ...Array.from({ length: 5 }, (_, i) =>
      n(`Préférence ${i}`, `${i} ${'réponse courte et franche '.repeat(8)}`, { zone: 'amygdale', forcer: true })));
    const [mas] = await creer(n('Mas, gestionnaire', 'Déploie des sites', { zone: 'prefrontal', statut: 'actif', importance: 5 }));
    avancer(1);
    await creer(...Array.from({ length: 15 }, (_, i) =>
      n(`Projet récent numéro ${i}`, `${i} ${'description assez longue '.repeat(8)}`, { zone: 'prefrontal', statut: 'actif', forcer: true })));
    const r = m.wake(ctx);
    expect(r.tokens).toBeLessThanOrEqual(600);
    for (let i = 0; i < 15; i++) expect(r.texte).toContain(`Projet récent numéro ${i}`);
    expect(r.texte).toMatch(new RegExp(`Projets actifs\\n[^\\n]*n${mas} Mas`));
  });
  it('ignore les projets terminés et guide quand tout est vide', async () => {
    expect(m.wake(ctx).texte).toContain('Oblivion est vide');
    await creer(n('Vieux projet', 'Livré', { zone: 'prefrontal', statut: 'termine' }));
    expect(m.wake(ctx).texte).not.toContain('Vieux projet');
  });
});

describe('dates', () => {
  const fuseau = process.env.TZ;
  afterEach(() => { if (fuseau === undefined) delete process.env.TZ; else process.env.TZ = fuseau; });
  it.each(['Europe/Paris', 'America/New_York', 'Pacific/Auckland'])('montre le jour de l’ordinateur (%s)', async (tz) => {
    process.env.TZ = tz;
    heure = new Date(2026, 11, 26, 0, 10);
    const [a, b] = await creer(n('Noté après minuit', 'premier sujet'), n('Daté', 'second thème', { valide_du: '2026-12-24' }));
    expect(m.open(ctx, { id: `n${a}` }).texte).toContain('noté le 2026-12-26');
    expect(m.open(ctx, { id: `n${b}` }).texte).toContain('· 2026-12-24]');
  });
});

describe('export et import', () => {
  it('rend une base identique, journal et corbeille compris', async () => {
    await creer(n('A', 'premier sujet', { ref: 'a' }), n('B', 'second thème', { liens: [{ vers: 'a', type: 'cause', raison: 'r' }] }));
    await m.revise(ctx, { id: 'n1', mode: 'remplacer', contenu: 'nouveau sujet', motif: 'm' });
    await m.forget(ctx, { id: 'n2' });
    const e = JSON.parse(JSON.stringify(exporterJson(m)));
    const b = new Memoire(':memory:', { encodeur: async () => encodeurDeTest() });
    importerJson(b, e);
    expect(exporterJson(b).tables).toEqual(e.tables);
    expect((await b.recall(ctx, { question: 'nouveau sujet' })).neurones).toEqual([3]);
    expect(() => importerJson(b, e)).toThrow('pas vide');
    e.tables.synapses[0].vers = 999;
    expect(() => importerJson(b, e, true)).toThrow('incohérent');
    expect(b.neurone(3)!.contenu).toBe('nouveau sujet');
    b.fermer();
    expect(exporterMarkdown(m)).toContain('nouveau sujet');
  });
  it('refuse un secret caché dans une ancienne version du journal', async () => {
    await creer(n('A', 'texte banal'));
    const e = JSON.parse(JSON.stringify(exporterJson(m)).replaceAll('texte banal', 'mdp : azerty99'));
    e.tables.neurons[0].contenu = 'propre';
    expect(() => importerJson(m, e, true)).toThrow('secret');
  });
});
