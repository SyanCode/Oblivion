import { AdditiveBlending, Color, Data3DTexture, DataUtils, DoubleSide, HalfFloatType, LinearFilter, RedFormat, ShaderMaterial, Vector4 } from 'three';

export const MAX_FOYERS = 24;
export const GRILLE = 64;
const COTE = 208;

const vide = () => {
  const t = new Data3DTexture(new Uint16Array(GRILLE ** 3), GRILLE, GRILLE, GRILLE);
  t.format = RedFormat; t.type = HalfFloatType; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
};

/** Valeurs partagées par toutes les matières. */
export const U = {
  t: { value: 0 }, vif: { value: new Color(1, 0.62, 0.16) }, dpr: { value: 1 },
  /** 0 : cerveau entier et opaque. 1 : plongée, corps transparent. */
  plongee: { value: 0 },
  /** Part de lumière de chaque zone, et présence d'un survol. */
  zones: { value: new Array<number>(9).fill(0) }, survol: { value: 0 },
  repos: { value: vide() }, foyers: { value: Array.from({ length: MAX_FOYERS }, () => new Vector4()) }, nFoyers: { value: 0 },
  /** Baisse la couleur vive quand on est tout près. */
  eclat: { value: 1 },
  naissance: { value: 0 }, densite: { value: 1 }, foule: { value: 1 },
};

/**
 * Lumière calme des neurones, déposée dans une grille puis floutée.
 * Le coût ne dépend pas du nombre de neurones.
 */
export function eclairer(pos: Float32Array, force: Float32Array): void {
  const n = GRILLE, pas = COTE / n, base = new Float32Array(n ** 3);
  for (let k = 0; k < force.length; k++) {
    const g = [0, 1, 2].map((j) => (pos[k * 3 + j]! + COTE / 2) / pas - 0.5), c = g.map(Math.floor), f = g.map((v, j) => v - c[j]!);
    if (!force[k] || c.some((v) => v < 0 || v >= n - 1)) continue;
    for (let i = 0; i < 8; i++) {
      const x = i & 1, y = (i >> 1) & 1, z = i >> 2;
      base[c[0]! + x + n * (c[1]! + y + n * (c[2]! + z))]! += force[k]! * (x ? f[0]! : 1 - f[0]!) * (y ? f[1]! : 1 - f[1]!) * (z ? f[2]! : 1 - f[2]!);
    }
  }
  const flou = (d2: number) => {
    let a = base;
    const r = Math.min(20, Math.ceil(Math.sqrt(d2 * 4.5) / pas)), noyau = Float32Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-(((i - r) * pas) ** 2) / d2));
    for (const saut of [1, n, n * n]) {
      const b = new Float32Array(a.length);
      for (let i = 0; i < a.length; i++) {
        const v = a[i]!;
        if (!v) continue;
        const c = Math.floor(i / saut) % n;
        for (let j = Math.max(-r, -c); j <= r && c + j < n; j++) b[i + j * saut]! += v * noyau[j + r]!;
      }
      a = b;
    }
    return a;
  };
  const pres = flou(70), loin = flou(480), t = U.repos.value, d = t.image.data as unknown as Uint16Array;
  for (let i = 0; i < d.length; i++) {
    const l = 0.5 * pres[i]! + 0.2 * loin[i]!;
    // Au-delà de quelques neurones voisins, la lumière plafonne au lieu de brûler.
    d[i] = l ? DataUtils.toHalfFloat(l / (1 + l / 4)) : 0;
  }
  t.needsUpdate = true;
}

const lumiere = /* glsl */ `
uniform highp sampler3D repos;uniform vec4 foyers[${MAX_FOYERS}];uniform int nFoyers;uniform float zones[9],survol,plongee,naissance;
vec2 lumiere(vec3 p){float a=0.;for(int i=0;i<nFoyers;i++){vec3 d=p-foyers[i].xyz;float q=dot(d,d);a+=foyers[i].w*(exp(-q/55.)+.33*exp(-q/380.));}
 return vec2(textureLod(repos,p/${COTE}.+.5,0.).r,a);}
float zone(float z){return zones[int(z+.5)];}`;

const vCorps = /* glsl */ `attribute vec2 inf;varying vec3 vp,vn,vv;varying vec4 vi;varying float vl;${lumiere}
void main(){vp=position;vn=normal;vec2 l=lumiere(position);vl=l.y;vi=vec4(inf.x,zone(inf.y),l.x,step(6.5,inf.y)*step(inf.y,7.5));vv=cameraPosition-position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

const fOpaque = /* glsl */ `uniform float survol,plongee,naissance;uniform vec3 vif;varying vec3 vp,vn,vv;varying vec4 vi;varying float vl;
float lame(vec3 p){return sin(length(vec3(p.x-20.,(p.y+36.)*1.15,p.z*.32))*3.1);}
void main(){vec3 n=normalize(vn),v=normalize(vv);
 if(vi.w>.5)n=normalize(n+.42*lame(vp)*normalize(vec3(vp.x-20.,vp.y+36.,vp.z*.3)));
 float nv=max(0.,dot(n,v)),creux=smoothstep(.75,-.55,vi.x),bord=pow(1.-nv,3.2);
 vec3 k=normalize(vec3(-.55,.75,.45)),k2=normalize(vec3(.8,.25,-.55));
 float dif=max(0.,dot(n,k)),sp=pow(max(0.,dot(reflect(-k,n),v)),26.),c2=pow(max(0.,dot(n,k2)),2.);
 vec3 c=vec3(.016,.020,.023)*(.25+dif*1.6)*mix(.18,1.,creux)+vec3(.62,.74,.80)*(bord*.34*mix(.25,1.,creux)+sp*.07*creux)+vec3(.55,.66,.74)*c2*.07*creux;
 c+=vec3(.50,.62,.68)*vi.z*.085*mix(.08,1.,creux);
 c*=mix(1.,mix(.42,1.5,vi.y),survol);
 c+=vec3(.55,.70,.76)*vi.y*survol*(.035+.05*dif)*mix(.15,1.,creux);
 c+=vif*(1.-exp(-vl*.75))*.62*mix(.10,1.,creux);
 gl_FragColor=vec4(c*(1.-plongee)*naissance,1.);}`;

const fVerre = /* glsl */ `uniform float plongee,naissance,eclat;uniform vec3 vif;varying vec3 vp,vn,vv;varying vec4 vi;varying float vl;
void main(){float nv=abs(dot(normalize(vn),normalize(vv))),creux=smoothstep(.75,-.55,vi.x);
 vec3 c=vec3(.55,.68,.75)*(pow(1.-nv,2.6)*.27+.010*creux)*mix(.13,1.,vi.y)+vif*(1.-exp(-vl))*.20*eclat*creux*mix(.25,1.,vi.y);
 gl_FragColor=vec4(c*plongee*naissance,1.);}`;

/** Poussière de matière. PROFOND : noyaux internes, visibles à travers le reste quand on les vise. */
const vPoussiere = /* glsl */ `attribute vec2 inf;varying vec3 c;uniform float dpr;uniform vec3 vif;${lumiere}
void main(){vec4 m=modelViewMatrix*vec4(position+normal*.35,1.);gl_Position=projectionMatrix*m;
 float nv=dot(normalize(normal),normalize(cameraPosition-position)),z=zone(inf.y),creux=smoothstep(.6,-.7,inf.x);vec2 l=lumiere(position);
#ifdef PROFOND
 float a=z*max(survol*(1.-plongee)*.5,plongee*.34)*(.35+pow(1.-abs(nv),1.5));float w=min(1.2,l.y)*.3*z*plongee;
#else
 float a=(.03+.20*pow(1.-abs(nv),2.))*creux+l.x*.20*creux,w=min(1.2,l.y)*creux*.5;
 a*=mix(mix(1.,mix(.4,1.7,z),survol),z*.72+.03,plongee);w*=mix(1.,z,plongee);
#endif
 c=(vec3(.72,.84,.90)*a+vif*w)*naissance;gl_PointSize=dpr*clamp(470./-m.z,.8,3.);if(a+w<.002)gl_Position=vec4(2.,2.,2.,1.);}`;
const fPoint = 'varying vec3 c;void main(){gl_FragColor=vec4(c*smoothstep(.5,.15,length(gl_PointCoord-.5))*.75,1.);}';

// k = (force, présence, vivacité, zone). Un souvenir peu servi a peu de force : il s'enfonce dans l'ombre.
const vNeurone = /* glsl */ `attribute vec4 k;varying vec4 v;uniform float dpr,plongee,survol,naissance,densite,foule;uniform float zones[9];
void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;
 float face=smoothstep(-.35,.25,dot(normalize(position),normalize(cameraPosition-position)));
 float z=zones[int(k.w+.5)],vu=k.y*mix(mix(.22,1.,max(face,k.z*.6))*mix(1.,mix(.35,1.25,z),survol),1.,plongee);
 v=vec4(k.x,vu*naissance,k.z,0.);
 gl_PointSize=dpr*mix(24.*mix(.75,1.,densite),40.,k.z*foule)*(.5+k.x*.7)*420./-m.z;if(v.y<.01)gl_Position=vec4(2.,2.,2.,1.);}`;
const fNeurone = /* glsl */ `varying vec4 v;uniform vec3 vif;
void main(){float d=length(gl_PointCoord-.5)*2.,n=smoothstep(.2,.12,d),h=pow(max(0.,1.-d),3.)*.35;
 vec3 c=mix(vec3(.72,.84,.90)*(.10+v.x*.85),mix(vif,vec3(1.,.9,.7),n)*1.3,min(1.,v.z*1.4));
 gl_FragColor=vec4(c*(n+h)*v.y,1.);}`;

// Un lien : ruban de largeur constante à l'écran, le long d'une courbe qui passe par l'intérieur.
// k = (poids, présence, vivacité, sens) ; dep = instant où le signal part.
const vLien = /* glsl */ `attribute vec3 a,b;attribute vec4 k;attribute float dep;varying vec2 q;varying vec4 v;varying float tt;
uniform float t,dpr,plongee;uniform vec2 ecran;
vec3 cb(float u){vec3 m=(a+b)*.5;m=mix(m,vec3(0.,2.,m.z*.4),min(.6,distance(a,b)/150.));return mix(mix(a,m,u),mix(m,b,u),u);}
void main(){v=k;tt=t-dep;float u=position.x;q=vec2(k.w>.5?1.-u:u,position.y);
 vec4 p=projectionMatrix*modelViewMatrix*vec4(cb(u),1.),r=projectionMatrix*modelViewMatrix*vec4(cb(u+.01),1.);
 vec2 d=normalize((r.xy/r.w-p.xy/p.w)*ecran+1e-5);float l=mix(1.2,2.5,k.z)*mix(1.,1.15,plongee)*dpr;
 p.xy+=vec2(-d.y,d.x)*position.y*l/ecran*p.w;gl_Position=k.y<.004?vec4(2.,2.,2.,1.):p;}`;
const fLien = /* glsl */ `varying vec2 q;varying vec4 v;varying float tt;uniform vec3 vif;uniform float densite,foule,plongee,survol,naissance,eclat;
void main(){float bord=1.-smoothstep(.25,1.,abs(q.y));
 float calme=(.05+.13*v.x)*mix(densite,.35+.65*densite,plongee)*mix(1.,2.4,plongee)*mix(1.,.5,survol*(1.-plongee));
 float tete=tt/.7,passe=smoothstep(tete+.02,tete-.02,q.x);
 float suite=tete<1.15?tete:fract(tt*.30),d=suite-q.x;
 float p=(d>0.?exp(-d*9.):0.)+exp(-pow(d*46.,2.));
 p*=tete<1.15?1.:smoothstep(.25,.9,v.z);
 vec3 c=vec3(.5,.62,.68)*calme+(vif*(.42+1.5*p)+vec3(1.,.8,.6)*p*.35)*v.z*passe*.8*eclat*foule;
 gl_FragColor=vec4(c*bord*v.y*naissance,1.);}`;

const lueur = { transparent: true, depthWrite: false, blending: AdditiveBlending } as const;
export const ecran = { value: { x: 1, y: 1 } };
export const matieres = {
  opaque: new ShaderMaterial({ uniforms: U, vertexShader: vCorps, fragmentShader: fOpaque }),
  verre: new ShaderMaterial({ uniforms: U, vertexShader: vCorps, fragmentShader: fVerre, side: DoubleSide, depthTest: false, ...lueur }),
  poussiere: new ShaderMaterial({ uniforms: U, vertexShader: vPoussiere, fragmentShader: fPoint, ...lueur }),
  profond: new ShaderMaterial({ uniforms: U, vertexShader: vPoussiere, fragmentShader: fPoint, defines: { PROFOND: 1 }, depthTest: false, ...lueur }),
  neurone: new ShaderMaterial({ uniforms: U, vertexShader: vNeurone, fragmentShader: fNeurone, depthTest: false, ...lueur }),
  lien: new ShaderMaterial({ uniforms: { ...U, ecran }, vertexShader: vLien, fragmentShader: fLien, side: DoubleSide, depthTest: false, ...lueur }),
};
