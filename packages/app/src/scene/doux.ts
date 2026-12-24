/** Un tableau de valeurs qui glissent vers leur cible. Ne coûte rien une fois arrivé. */
export class Doux {
  readonly v: Float32Array;
  readonly cible: Float32Array;
  private bouge = true;
  constructor(n: number) { this.v = new Float32Array(n); this.cible = new Float32Array(n); }
  viser(i: number, c: number): void { if (this.cible[i] !== c) { this.cible[i] = c; this.bouge = true; } }
  poser(i: number, c: number): void { this.v[i] = this.cible[i] = c; }
  /** Renvoie vrai si une valeur a changé. */
  avancer(dt: number, vitesse: number): boolean {
    if (!this.bouge) return false;
    const a = 1 - Math.exp(-dt * vitesse);
    this.bouge = false;
    for (let i = 0; i < this.v.length; i++) {
      const d = this.cible[i]! - this.v[i]!;
      if (!d) continue;
      if (Math.abs(d) < 0.003) this.v[i] = this.cible[i]!; else { this.v[i]! += d * a; this.bouge = true; }
    }
    return true;
  }
}
