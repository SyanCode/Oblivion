import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Etat } from '../etat';
import { ZONES, type Zone } from '../types';
import { monde } from './monde';
import { immobile } from './suivi';

const ANGLES: Record<Zone, [number, number, number]> = {
  prefrontal: [-0.51, 0.16, 0.84], temporal: [-0.12, -0.05, 1], parietal: [0.25, 0.42, 0.86], occipital: [0.75, 0.15, 0.65], moteur: [-0.1, 0.45, 0.88],
  cervelet: [0.62, -0.12, 0.76], tronc: [0.12, -0.12, 1], hippocampe: [-0.2, 0.12, 1], amygdale: [-0.5, 0.06, 0.86],
};
const DUREE = 1.5;
const adoucir = (x: number) => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);

/** La caméra : vols entre les vues, rotation libre à la souris, léger balancement au repos. */
export class Pilote {
  readonly ctl: OrbitControls;
  private de = { cible: new Vector3(), s: new Spherical(), marge: 0, cote: 0 };
  private vers = { cible: new Vector3(0, -8, 0), s: new Spherical(), marge: 0, cote: 0 };
  private x = 1; private marge = 0; private cote = 0; private geste = -1e3; private balance = 0; private taille = '';
  plongee = 0;

  constructor(private readonly cam: PerspectiveCamera, toile: HTMLElement) {
    this.ctl = new OrbitControls(cam, toile);
    this.ctl.enablePan = false; this.ctl.enableDamping = true; this.ctl.dampingFactor = 0.08;
    this.ctl.minDistance = 60; this.ctl.maxDistance = 760; this.ctl.rotateSpeed = 0.7;
    this.ctl.addEventListener('start', () => { this.x = 1; this.geste = Infinity; });
    this.ctl.addEventListener('end', () => { this.geste = performance.now(); });
    this.vers.s.setFromVector3(new Vector3(-150, 104, 430));
    cam.position.setFromSpherical(this.vers.s).add(this.vers.cible);
    this.ctl.target.copy(this.vers.cible);
  }

  aller(e: Etat, instantane = false): void {
    const v = e.vue, n = v.type === 'neurone' ? e.neurones.get(v.id) : undefined, zone = v.type === 'zone' ? v.zone : n?.zone;
    this.de.cible.copy(this.ctl.target);
    this.de.s.setFromVector3(this.cam.position.clone().sub(this.ctl.target));
    this.de.marge = this.marge; this.de.cote = this.cote;
    if (zone && monde.anatomie) {
      const c = monde.anatomie.centres[ZONES.indexOf(zone)]!, dir = new Vector3(...ANGLES[zone]).normalize();
      const lieu = n && monde.reseau?.lieu(n.id);
      this.vers.cible.copy(c.p);
      let d = MathUtils.clamp(c.rayon * 6.3, 115, 330);
      if (lieu) {
        this.vers.cible.lerp(lieu, 0.7); d *= 0.82;
        if (lieu.z < 0) dir.z *= -1;
      }
      this.vers.s.setFromVector3(dir.multiplyScalar(d));
    } else {
      this.vers.cible.set(0, -8, 0);
      this.vers.s.setFromVector3(new Vector3(-150, 104, 430));
    }
    this.vers.marge = zone ? 1 : 0;
    // Jarvis parle à droite : le cerveau entier lui laisse la place.
    this.vers.cote = v.type === 'jarvis' ? 1 : 0;
    // Le chemin le plus court autour du cerveau.
    const dt = this.vers.s.theta - this.de.s.theta;
    this.vers.s.theta = this.de.s.theta + Math.atan2(Math.sin(dt), Math.cos(dt));
    this.x = instantane || immobile() ? 0.9999 : 0;
  }

  avancer(dt: number, l: number, h: number): void {
    if (this.x < 1) {
      this.x = Math.min(1, this.x + dt / DUREE);
      const k = adoucir(this.x), s = new Spherical(MathUtils.lerp(this.de.s.radius, this.vers.s.radius, k), MathUtils.lerp(this.de.s.phi, this.vers.s.phi, k), MathUtils.lerp(this.de.s.theta, this.vers.s.theta, k));
      this.ctl.target.lerpVectors(this.de.cible, this.vers.cible, k);
      this.cam.position.setFromSpherical(s).add(this.ctl.target);
      this.marge = MathUtils.lerp(this.de.marge, this.vers.marge, k);
      this.cote = MathUtils.lerp(this.de.cote, this.vers.cote, k);
      this.balance = 0;
      this.cam.lookAt(this.ctl.target);
    } else {
      // Au repos, un balancement de quelques degrés donne la profondeur sans jamais perdre l'orientation.
      if (!immobile() && performance.now() - this.geste > 2500) {
        this.balance += dt;
        const v = Math.sin(this.balance * 0.16) * 0.022 * dt * (this.marge > 0.5 ? 0.5 : 1);
        this.cam.position.sub(this.ctl.target).applyAxisAngle(this.cam.up, -v).add(this.ctl.target);
      }
      this.ctl.update();
    }
    this.plongee = MathUtils.smoothstep(this.marge, 0.15, 0.85);
    const petit = l < 900, cle = `${l},${h},${this.marge},${this.cote}`;
    if (cle !== this.taille) {
      this.taille = cle;
      this.cam.aspect = l / h; this.cam.zoom = petit ? Math.min(0.9, (l / h) * 0.95) : 1;
      if (petit) this.cam.setViewOffset(l, h, 0, h * 0.14, l, h);
      else this.cam.setViewOffset(l, h, (this.marge * 0.13 + this.cote * 0.15) * l, (1 - this.marge) * h * 0.012, l, h);
      this.cam.updateProjectionMatrix();
    }
    this.cam.updateMatrixWorld();
  }
}
