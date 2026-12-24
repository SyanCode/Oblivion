"""Fabrique src/anatomie/corps.bin. Rarement utile : le résultat est versionné.

    pip install nilearn scikit-image trimesh
    python preparer.py <nilearn/datasets/data/> <corps.bin>

Provenance et licences des données : LICENCES.txt."""
import nibabel as nib,numpy as np,sys,trimesh
from scipy.spatial import cKDTree
from scipy import ndimage as nd
from skimage.measure import marching_cubes
D=sys.argv[1];rng=np.random.default_rng(7)
Z=['tronc','prefrontal','hippocampe','temporal','parietal','occipital','moteur','cervelet','amygdale']
def normals(v,f):
    n=np.zeros_like(v);c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for i in range(3):np.add.at(n,f[:,i],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
V=[];F=[];S=[];o=0
for h in 'left','right':
    g=nib.load(D+f'fsaverage5/pial_{h}.gii.gz');v=g.darrays[0].data.astype(float);f=g.darrays[1].data
    V.append(v);F.append(f+o);S.append(nib.load(D+f'fsaverage5/sulc_{h}.gii.gz').darrays[0].data);o+=len(v)
V=np.vstack(V);F=np.vstack(F);S=np.concatenate(S);N=normals(V,F)
if ((V-V.mean(0))*N).sum()<0:F=F[:,::-1];N=-N
def zone(p):
    x,y,z=np.abs(p[:,0]),p[:,1],p[:,2];j=2.5*np.sin(z*.23+x*.11);y=y+j
    r=np.full(len(p),4);yc=-5-.42*(z-20)
    r[y>yc]=6;r[y>yc+17]=1
    syl=-12+(15-y)*.58
    r[(z<np.minimum(syl,16))&(y<20)&(x>16)]=3
    r[(z<8)&(y>=yc)&(r!=3)]=1
    r[y< -62-np.maximum(0,z-5)*.6]=5
    r[(z<6)&(y<-45)&(x<=16)]=5
    return r
zv=zone(V)
# cervelet et tronc : volume MNI prive de ce qui touche le cortex
im=nib.load(D+'mni_icbm152_gm_tal_nlin_sym_09a_converted.nii.gz');A=im.affine;gm=im.get_fdata();wm=nib.load(D+'mni_icbm152_wm_tal_nlin_sym_09a_converted.nii.gz').get_fdata()
I=np.argwhere((gm+wm)>110);P=I+A[:3,3];k=(P[:,2]<-2)&(P[:,1]<-5)&(P[:,1]>-100)&(np.abs(P[:,0])<60);I,P=I[k],P[k]
d,i=cKDTree(V).query(P);ins=((P-V[i])*N[i]).sum(1)<0
x,y,z=np.abs(P[:,0]),P[:,1],P[:,2]
tronc=(x<17-np.maximum(0,-25-z)*.12)&(y>-46+np.maximum(0,-20-z)*.12)&(y<-8)&(z<-6)&((x<13)|(z<-18))
cerv=(z< -12-(-45-y)*.22)&(y<-36)&~tronc&~(ins&(d>1.5))&(z<-10)
def vol(k):
    m=np.zeros(gm.shape,bool);m[tuple(I[k].T)]=1;m=nd.binary_opening(m,iterations=2);l,n=nd.label(m)
    if n>1:m=l==1+np.argmax(nd.sum(m,l,range(1,n+1)))
    m=nd.binary_fill_holes(nd.binary_closing(m,iterations=2));q=nd.gaussian_filter(m.astype(float),1.3)
    v,f,_,_=marching_cubes(q,.5,step_size=2);v=v+A[:3,3];n=normals(v,f)
    if ((v-v.mean(0))*n).sum()<0:f=f[:,::-1];n=-n
    return v,f.copy(),n
cv,cf,cn=vol(cerv);tv,tf,tn=vol(tronc)
print('cervelet',cv.min(0),cv.max(0),len(cv),'tronc',tv.min(0),tv.max(0),len(tv))
fol=np.sin((np.hypot(cv[:,1]+38,(cv[:,2]+30)*1.0)*1.0+np.arctan2(cv[:,2]+30,-(cv[:,1]+38))*22)*1.0+np.abs(cv[:,0])*.05)
def samp(v,f,n,s,z,num):
    a=np.linalg.norm(np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),axis=1);t=rng.choice(len(f),num,p=a/a.sum())
    b=rng.dirichlet([1,1,1],num);w=lambda q:np.einsum('ij,ij...->i...',b,q[f[t]])
    return w(v),w(n),w(s),(z[f[t,0]] if hasattr(z,'__len__') else np.full(num,z))
def tube(c,r,num,z):
    c=np.array(c,float);out=[]
    for sg in(-1,1):
        t=rng.random(num)*(len(c)-1);i=np.minimum(t.astype(int),len(c)-2);u=(t-i)[:,None];p=c[i]*(1-u)+c[i+1]*u
        rr=np.interp(t,range(len(r)),r);q=rng.normal(size=(num,3));q/=np.linalg.norm(q,axis=1,keepdims=True)
        p=p+q*(rr*rng.random(num)**.33)[:,None];p[:,0]*=sg;out.append((p,q))
    p=np.vstack([a for a,_ in out]);return p,np.vstack([b for _,b in out]),np.full(len(p),-.6),np.full(len(p),z)
parts=[samp(V,F,N,S,zv,430000),samp(cv,cf,cn,fol,7,80000),samp(tv,tf,tn,np.zeros(len(tv)),0,24000),
 tube([(20,-9,-21),(27,-15,-19),(31,-24,-14),(29,-33,-7),(22,-39,0)],[5,5,4,3.5,2.5],6000,2),tube([(21,-3,-19),(24,-5,-18)],[6,6],3000,8)]
P=np.vstack([p[0] for p in parts]);Q=np.vstack([p[1] for p in parts]);s=np.concatenate([p[2] for p in parts]);zz=np.concatenate([p[3] for p in parts])
C=np.array([0,-18,12.]);P=P-C
VV=np.vstack([V,cv,tv])-C;FF=np.vstack([F,cf+len(V),tf+len(V)+len(cv)])
mv,mf=trimesh.remesh.subdivide_loop(VV,FF,1)
surf=(zz!=2)&(zz!=8);_,i=cKDTree(P[surf]).query(mv,k=6);ms=s[surf][i].mean(1);mz=zz[surf][i[:,0]]
# points par zone, rangés le long d'une courbe de Morton : des indices bien répartis donnent des places bien réparties
def morton(p):
    q=((p+110)/220*1023).astype(np.int64);r=np.zeros(len(p),np.int64)
    for b in range(10):
        for a in range(3):r|=((q[:,a]>>b)&1)<<(3*b+a)
    return r
N0=200000;ordre=[];bornes=[0]
for k in range(9):
    j=np.flatnonzero(zz==k);j=j[:max(5000,int(len(j)*N0/len(zz)))];j=j[np.argsort(morton(P[j]))];ordre.append(j);bornes.append(bornes[-1]+len(j))
o=np.concatenate(ordre)
def q8(a,e):return (a*e).round().clip(-127,127).astype('i1').tobytes()
with open(sys.argv[2],'wb') as f:
    f.write(np.array([len(mv),len(mf),len(o),*bornes],'<u4').tobytes());f.write(mf.astype('<u4').tobytes())
    f.write((mv*200).round().astype('<i2').tobytes());f.write((P[o]*200).round().astype('<i2').tobytes())
    f.write(q8(ms,60));f.write(mz.astype('u1').tobytes());f.write(q8(Q[o],126));f.write(q8(s[o],60))
print(len(mv),'sommets',len(mf),'triangles',len(o),'points',bornes)
