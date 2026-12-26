import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HalfFloatType, NoToneMapping, Vector2, Vector3, WebGLRenderTarget, type LineBasicMaterial, type Mesh, type PerspectiveCamera } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { aller, changer, lire, useEtat } from '../etat';
import { niveau } from '../jarvis/voix';
import { bureau } from '../jarvis/bureau';
import { ZONES } from '../types';
import { Etiquettes } from '../ui/Etiquettes';
import type { Anatomie } from './anatomie';
import { dessinerAnneau } from './anneau';
import { Pilote } from './camera';
import { ecran, matieres, U } from './matieres';
import { monde } from './monde';
import { Reseau } from './reseau';
import { apres, immobile, suivis } from './suivi';

const glisser = (v: number, cible: number, dt: number, vitesse: number) => (immobile() ? cible : Math.abs(cible - v) < 0.002 ? cible : v + (cible - v) * (1 - Math.exp(-dt * vitesse)));
/** Finesse imposée par l'adresse (?finesse=1), pour les mesures. Sinon elle s'adapte à la carte graphique. */
const FINESSE = Number(new URLSearchParams(location.search).get('finesse')) || 0;

function Scene({ anatomie }: { anatomie: Anatomie }) {
  const { gl, camera, scene, size, invalidate } = useThree();
  const corps = useRef<Mesh>(null), verre = useRef<Mesh>(null), liens = useRef<Mesh>(null);
  const reseau = useMemo(() => new Reseau(anatomie), [anatomie]);
  const version = useEtat((e) => e.version), vue = useEtat((e) => e.vue), onde = useEtat((e) => e.onde), phase = useEtat((e) => e.phase);
  const [dpr, setDpr] = useState(FINESSE || Math.min(devicePixelRatio, 2));
  const pilote = useMemo(() => new Pilote(camera as PerspectiveCamera, gl.domElement), [camera, gl]);
  const jour = useEtat((e) => e.neurones);
  const affiche = useEtat((e) => e.temps?.jour), premier = useEtat((e) => e.temps?.jours[0]?.jour);
  const anneau = useMemo(() => dessinerAnneau([...jour.values()], affiche, premier), [version, affiche, premier, new Date().getDate()]);
  const derniere = useRef(''), mesure = useRef({ n: 0, t: 0, lent: 0 }), souffle = useRef({ base: U.naissance.value, voix: 0 });

  useMemo(() => { monde.anatomie = anatomie; monde.reseau = reseau; reseau.charger(lire()); }, [anatomie, reseau, version]);
  useEffect(() => { if (liens.current) liens.current.geometry = reseau.liens; }, [reseau, version]);
  useEffect(() => { changerReperes(anneau.reperes); return () => { anneau.trait.geometry.dispose(); (anneau.trait.material as LineBasicMaterial).dispose(); }; }, [anneau]);
  useEffect(() => { if (lire().onde) reseau.allumer(lire().onde); }, [reseau, onde]);
  useEffect(() => {
    reseau.viser(lire());
    const cle = JSON.stringify(vue) + (phase === 'pret');
    if (cle !== derniere.current) pilote.aller(lire(), !derniere.current);
    derniere.current = cle;
  }, [reseau, pilote, vue, version, phase]);
  useEffect(() => () => pilote.ctl.dispose(), [pilote]);

  const image = useMemo(() => {
    const cible = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    const c = new EffectComposer(gl, cible), halo = new UnrealBloomPass(new Vector2(1, 1), 0.38, 0.35, 0.42);
    c.addPass(new RenderPass(scene, camera)); c.addPass(halo); c.addPass(new OutputPass());
    return { c, halo };
  }, [gl, scene, camera]);
  useEffect(() => () => image.c.dispose(), [image]);
  useEffect(() => {
    gl.setPixelRatio(dpr); gl.setSize(size.width, size.height, false);
    image.c.setPixelRatio(dpr); image.c.setSize(size.width, size.height);
    U.dpr.value = dpr * Math.min(1.25, Math.max(0.7, size.height / 900));
    ecran.value = { x: size.width * dpr / 2, y: size.height * dpr / 2 };
    invalidate();
  }, [gl, image, size, dpr, invalidate]);

  useFrame((_, brut) => {
    const debut = performance.now(), dt = Math.min(brut, 0.1), e = lire(), fixe = immobile();
    const t = debut / 1000;
    U.t.value = fixe ? (e.onde ? e.onde.t0 + 40 : 0) : t;
    pilote.avancer(dt, size.width, size.height);
    U.plongee.value = pilote.plongee;
    // Le cerveau s'éclaire avec la voix : la tienne, puis celle de Jarvis.
    const s = souffle.current;
    s.base = glisser(s.base, e.phase === 'pret' ? 1 : 0.35, dt, 1.6);
    s.voix += ((fixe ? 0 : niveau.v) - s.voix) * (1 - Math.exp(-dt * 9));
    if (e.micro.parle) niveau.v *= Math.exp(-dt * 4);
    U.naissance.value = s.base * (1 + 0.55 * s.voix);
    const zoneVue = e.vue.type === 'zone' ? e.vue.zone : e.vue.type === 'neurone' ? e.neurones.get(e.vue.id)?.zone : undefined;
    U.eclat.value = glisser(U.eclat.value, e.vue.type === 'zone' ? 0.45 : 1, dt, 4);
    U.survol.value = glisser(U.survol.value, e.survol && !zoneVue ? 1 : 0, dt, 7);
    ZONES.forEach((z, i) => { U.zones.value[i] = glisser(U.zones.value[i]!, z === (zoneVue ?? e.survol) ? 1 : 0, dt, zoneVue ? 4 : 9); });
    reseau.avancer(t, dt, fixe);
    corps.current!.visible = pilote.plongee < 1; verre.current!.visible = pilote.plongee > 0;
    matieres.opaque.depthWrite = pilote.plongee < 0.5;
    (anneau.trait.material as LineBasicMaterial).opacity = (1 - pilote.plongee) * s.base; anneau.trait.visible = pilote.plongee < 1;
    image.halo.strength = 0.38 - 0.06 * pilote.plongee;
    const v = new Vector3();
    for (const suivi of suivis) {
      const p = suivi.lieu();
      if (!p) continue;
      v.copy(p).project(camera);
      suivi.maj((v.x + 1) / 2 * size.width, (1 - v.y) / 2 * size.height, p.x * camera.position.x + p.z * camera.position.z > -900);
    }
    for (const f of apres) f();
    image.c.render(dt);
    // Une carte graphique qui ne suit pas dessine moins de pixels, plutôt que moins d'images.
    const m = mesure.current;
    m.n++; m.t += brut; if (brut > 0.024) m.lent++;
    if (m.n >= 90) { if (!FINESSE && m.lent > 60 && dpr > 0.75) setDpr(Math.max(0.75, dpr - 0.5)); mesure.current = { n: 0, t: 0, lent: 0 }; }
    compteur.cpu = compteur.cpu * 0.95 + (performance.now() - debut) * 0.05; compteur.images++;
  }, 1);

  return (
    <>
      <color attach="background" args={[0x030405]} />
      <mesh ref={corps} geometry={anatomie.corps} material={matieres.opaque} renderOrder={1} />
      <mesh ref={verre} geometry={anatomie.corps} material={matieres.verre} renderOrder={2} />
      <points geometry={anatomie.poussiere} material={matieres.poussiere} renderOrder={4} frustumCulled={false} />
      <points geometry={anatomie.profond} material={matieres.profond} renderOrder={4} frustumCulled={false} />
      <primitive object={anneau.trait} />
      <mesh ref={liens} geometry={reseau.liens} material={matieres.lien} renderOrder={10} frustumCulled={false} />
      <points geometry={reseau.neurones} material={matieres.neurone} renderOrder={11} frustumCulled={false} />
    </>
  );
}
export const compteur = { cpu: 0, images: 0 };
(window as unknown as { oblivion?: object }).oblivion = { compteur, U };

let changerReperes: (r: ReturnType<typeof dessinerAnneau>['reperes']) => void = () => undefined;

export default function Cerveau({ anatomie }: { anatomie: Anatomie }) {
  const [actif, setActif] = useState(!document.hidden), [perdu, setPerdu] = useState(false);
  const [reperes, setReperes] = useState<ReturnType<typeof dessinerAnneau>['reperes']>([]);
  changerReperes = setReperes;
  const depart = useRef<[number, number]>([0, 0]);
  // L'application Windows écoute aussi fenêtre fermée : elle dit elle-même quand dessiner.
  useEffect(() => { bureau?.surVisible(setActif); const f = () => setActif(!document.hidden); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);

  /** Le neurone visible le plus proche du pointeur, à 16 pixels près. */
  const viser = (x: number, y: number): number => {
    const r = monde.reseau;
    if (!r || !projeter) return 0;
    let best = 0, d = 16 ** 2;
    const v = new Vector3();
    for (let i = 0; i < r.liste.length; i++) {
      if (r.presence.cible[i]! < 0.2) continue;
      projeter(v.fromArray(r.position, i * 3));
      const q = (v.x - x) ** 2 + (v.y - y) ** 2;
      if (v.z < 1 && q < d) { d = q; best = r.liste[i]!.id; }
    }
    return best;
  };
  const survolee = useRef(0);
  return (
    <>
      <Canvas
        className="toile" flat frameloop={actif && !perdu ? 'always' : 'never'} dpr={1} camera={{ fov: 28, near: 5, far: 2500 }}
        gl={{ antialias: false, toneMapping: NoToneMapping, powerPreference: 'high-performance' }}
        onCreated={({ gl, camera, size }) => {
          projeter = (v) => { v.project(camera); v.x = (v.x + 1) / 2 * gl.domElement.clientWidth; v.y = (1 - v.y) / 2 * gl.domElement.clientHeight; };
          void size;
          gl.domElement.setAttribute('aria-hidden', 'true');
          gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setPerdu(true); });
          gl.domElement.addEventListener('webglcontextrestored', () => setPerdu(false));
        }}
        onPointerDown={(e) => { depart.current = [e.clientX, e.clientY]; }}
        onPointerMove={(e) => {
          if (e.buttons) return;
          const id = viser(e.clientX, e.clientY);
          if (id !== survolee.current) { survolee.current = id; changer({ vise: id }); }
        }}
        onPointerLeave={() => { survolee.current = 0; changer({ vise: 0 }); }}
        onPointerUp={(e) => {
          if (Math.hypot(e.clientX - depart.current[0], e.clientY - depart.current[1]) > 5) return;
          const id = viser(e.clientX, e.clientY);
          if (id) aller({ type: 'neurone', id });
        }}
      >
        <Scene anatomie={anatomie} />
      </Canvas>
      <Etiquettes reperes={reperes} />
    </>
  );
}
let projeter: ((v: Vector3) => void) | null = null;
