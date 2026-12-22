// Mundo em tamanho real: 1 unidade = 1 metro. Ruas e lugares: OpenStreetMap (OpenFreeMap). Relevo: Terrain Tiles. Imagem: Sentinel-2 cloudless (EOX).
import * as T from 'three';
export const ss=(a,b,x)=>{x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t,lim=(x,a,b)=>x<a?a:x>b?b:x;
export function rnd(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
// ruído de gradiente
const pm=new Uint8Array(512),gx=new Float32Array(256),gz=new Float32Array(256);{const r=rnd(42);for(let i=0;i<256;i++){pm[i]=i;const a=r()*6.283;gx[i]=Math.cos(a);gz[i]=Math.sin(a)}for(let i=255;i>0;i--){const j=r()*(i+1)|0,t=pm[i];pm[i]=pm[j];pm[j]=t}for(let i=0;i<256;i++)pm[i+256]=pm[i]}
export function noise(x,z,per=256){const X=Math.floor(x),Z=Math.floor(z),fx=x-X,fz=z-Z,w=(a)=>((a%per)+per)%per&255,x0=w(X),x1=w(X+1),z0=w(Z),z1=w(Z+1),u=fx*fx*fx*(fx*(fx*6-15)+10),v=fz*fz*fz*(fz*(fz*6-15)+10);
 const g=(a,b,p,q)=>{const i=pm[pm[a]+b];return gx[i]*p+gz[i]*q};
 return 1.5*mix(mix(g(x0,z0,fx,fz),g(x1,z0,fx-1,fz),u),mix(g(x0,z1,fx,fz-1),g(x1,z1,fx-1,fz-1),u),v)}

// ---- projeção
const RT=6378137,KP=Math.cos(5.3*Math.PI/180),PER=2*Math.PI*RT*KP;export const O={x:0,z:0},RAIZ=32768;
export const abs=(la,lo)=>[RT*lo*Math.PI/180*KP,-RT*Math.asinh(Math.tan(la*Math.PI/180))*KP];
export const local=(la,lo)=>{const a=abs(la,lo);return[a[0]-O.x,a[1]-O.z]};
export const latlon=(x,z)=>[Math.atan(Math.sinh(-(z+O.z)/KP/RT))*180/Math.PI,(x+O.x)/KP/RT*180/Math.PI];
export const tam=z=>PER/2**z,ladX=(x,z)=>Math.floor((x+O.x+PER/2)/tam(z)),ladZ=(y,z)=>Math.floor((y+O.z+PER/2)/tam(z)),origem=(tx,ty,z)=>[tx*tam(z)-PER/2-O.x,ty*tam(z)-PER/2-O.z];
// ---- rede
const URL_D='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/',URL_S='https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/';let URL_V=null;
export const rede={ok:0,falha:0,ult:''};
async function baixa(u,tipo){for(let n=0;n<3;n++){try{const r=await fetch(u);if(r.status==404||r.status==204)return null;if(!r.ok)throw Error('HTTP '+r.status);const b=await r[tipo]();rede.ok++;return b}catch(e){rede.ult=u.split('/')[2]+': '+e.message;await new Promise(r=>setTimeout(r,500*(n+1)))}}rede.falha++;return null}
const img=async u=>{const b=await baixa(u,'blob');return b&&b.size?createImageBitmap(b,{colorSpaceConversion:'none',premultiplyAlpha:'none'}):null};
// ---- relevo: janelas de altitude em dois níveis
const NIV=[{z:12,n:3},{z:9,n:3}];for(const l of NIV){l.N=l.n*256;l.a=null;l.c=new Map()}
const lerAlt=async(l,x,y)=>{const k=x+'_'+y;if(l.c.has(k))return l.c.get(k);const p=(async()=>{const b=await img(URL_D+l.z+'/'+x+'/'+y+'.png');if(!b)return null;const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(b,0,0);const d=g.getImageData(0,0,256,256).data,o=new Float32Array(65536);for(let i=0;i<65536;i++)o[i]=d[i*4]*256+d[i*4+1]+d[i*4+2]/256-32768;return o})();l.c.set(k,p);if(l.c.size>60)l.c.delete(l.c.keys().next().value);return p};
export async function relevo(x,z){let mudou=false;await Promise.all(NIV.map(async l=>{const tx=ladX(x,l.z)-1,ty=ladZ(z,l.z)-1;if(l.a&&l.tx==tx&&l.ty==ty&&l.o==O.x)return;const P=[];for(let j=0;j<3;j++)for(let i=0;i<3;i++)P.push(lerAlt(l,tx+i,ty+j));const R=await Promise.all(P),a=new Float32Array(l.N*l.N);R.forEach((t,q)=>{if(!t)return;const X=q%3*256,Y=(q/3|0)*256;for(let j=0;j<256;j++)a.set(t.subarray(j*256,j*256+256),(Y+j)*l.N+X)});const[ox,oz]=origem(tx,ty,l.z);Object.assign(l,{a,tx,ty,ox,oz,o:O.x,p:tam(l.z)/256});mudou=true}));return mudou}
function sp(l,x,z){const N=l.N,A=l.a,fx=(x-l.ox)/l.p-.5,fz=(z-l.oz)/l.p-.5,i=Math.floor(fx),j=Math.floor(fz);if(i<1||j<1||i>N-3||j>N-3)return null;const u=fx-i,v=fz-j,a0=(1-u)**3/6,a1=(3*u*u*u-6*u*u+4)/6,a2=(-3*u*u*u+3*u*u+3*u+1)/6,a3=u*u*u/6,b0=(1-v)**3/6,b1=(3*v*v*v-6*v*v+4)/6,b2=(-3*v*v*v+3*v*v+3*v+1)/6,b3=v*v*v/6,f=y=>{const k=y*N+i-1;return A[k]*a0+A[k+1]*a1+A[k+2]*a2+A[k+3]*a3};return f(j-1)*b0+f(j)*b1+f(j+1)*b2+f(j+2)*b3}
export function dem(x,z){const l=NIV[0],g=NIV[1];let h=null,w=0;if(l.a&&l.o==O.x){h=sp(l,x,z);if(h!=null){const e=Math.min(x-l.ox,z-l.oz,l.ox+l.N*l.p-x,l.oz+l.N*l.p-z);w=ss(100,1600,e)}}if(w>=1)return h;const q=g.a&&g.o==O.x?sp(g,x,z):null;return h==null?q??0:q==null?h:mix(q,h,w)}
// ---- satélite
const SAT=[{z:14,n:8,t:'tSat',u:'uSat'},{z:11,n:8,t:'tSatB',u:'uSatB'}];
export async function satelite(x,z,pronto){await Promise.all(SAT.map(async s=>{const m=s.n/2,tx=Math.round((x+O.x+PER/2)/tam(s.z))-m,ty=Math.round((z+O.z+PER/2)/tam(s.z))-m;if(s.o==O.x&&Math.abs(tx-s.tx)<2&&Math.abs(ty-s.ty)<2)return;const o0=O.x;s.o=O.x;s.tx=tx;s.ty=ty;const c=document.createElement('canvas');c.width=c.height=s.n*256;const g=c.getContext('2d',{willReadFrequently:s.z==14});let ok=0;const L=[];for(let j=0;j<s.n;j++)for(let i=0;i<s.n;i++)L.push([Math.hypot(i-m+.5,j-m+.5),i,j]);L.sort((a,b)=>a[0]-b[0]);await Promise.all([0,1,2,3,4,5].map(async()=>{while(L.length){const[,i,j]=L.shift();const b=await img(URL_S+s.z+'/'+(ty+j)+'/'+(tx+i)+'.jpg');if(b){g.drawImage(b,i*256,j*256);ok++}}}));if(o0!=O.x||s.tx!=tx||s.ty!=ty)return;if(!ok){s.o=null;return}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.flipY=false;t.anisotropy=8;U[s.t].value?.dispose();U[s.t].value=t;const[ox,oz]=origem(tx,ty,s.z);U[s.u].value.set(ox,oz,s.n*tam(s.z));if(s.z==14){const q=document.createElement('canvas');q.width=q.height=1024;const h=q.getContext('2d',{willReadFrequently:true});h.drawImage(c,0,0,1024,1024);s.px=h.getImageData(0,0,1024,1024).data;s.ox=ox;s.oz=oz;s.w=s.n*tam(14)}pronto?.()}))}
export function verdeSat(x,z){const s=SAT[0];if(!s.px||s.o!=O.x)return -1;const i=Math.floor((x-s.ox)/s.w*1024),j=Math.floor((z-s.oz)/s.w*1024);if(i<0||j<0||i>1023||j>1023)return -1;const k=(j*1024+i)*4,r=s.px[k],g=s.px[k+1],b=s.px[k+2];return lim((g*1.06-r)/22+.42-(r+g+b)/3/420,0,1)}
// ---- mapa vetorial (formato MVT)
function mvt(buf){const b=new Uint8Array(buf),dv=new DataView(b.buffer,b.byteOffset,b.length),td=new TextDecoder();let p=0;const vi=()=>{let r=0,m=1,c;do{c=b[p++];r+=(c&127)*m;m*=128}while(c&128);return r},zz=n=>n%2?-(n+1)/2:n/2;
 const msg=(fim,f)=>{while(p<fim){const t=vi(),n=Math.floor(t/8),w=t&7;const r=f(n,w);if(!r){if(w==0)vi();else if(w==2)p+=vi();else if(w==1)p+=8;else p+=4}}};const L={};
 msg(b.length,(n,w)=>{if(n!=3)return;const f=vi()+p,l={f:[],k:[],v:[],e:4096};let nome='';msg(f,(n)=>{if(n==1){const q=vi();nome=td.decode(b.subarray(p,p+q));p+=q}else if(n==3){const q=vi();l.k.push(td.decode(b.subarray(p,p+q)));p+=q}else if(n==5)l.e=vi();else if(n==4){const F=vi()+p;let v=null;msg(F,(n)=>{if(n==1){const q=vi();v=td.decode(b.subarray(p,p+q));p+=q}else if(n==2){v=dv.getFloat32(p,true);p+=4}else if(n==3){v=dv.getFloat64(p,true);p+=8}else if(n==4||n==5)v=vi();else if(n==6)v=zz(vi());else if(n==7)v=!!vi();else return;return 1});l.v.push(v)}else if(n==2){const F=vi()+p,o={t:0,g:[],tg:[]};msg(F,(n)=>{if(n==2){const q=vi()+p;while(p<q)o.tg.push(vi())}else if(n==3)o.t=vi();else if(n==4){const q=vi()+p;let x=0,y=0,cur=null;while(p<q){const c=vi(),id=c&7;let k=c>>3;if(id==7){if(cur)cur.push(cur[0],cur[1]);continue}while(k--){x+=zz(vi());y+=zz(vi());if(id==1){cur=[];o.g.push(cur)}cur.push(x,y)}}}else return;return 1});l.f.push(o)}else return;return 1});
  for(const o of l.f){o.p={};for(let i=0;i<o.tg.length;i+=2)o.p[l.k[o.tg[i]]]=l.v[o.tg[i+1]];delete o.tg}L[nome]=l;return 1});return L}
export const quad=new Map();const MR=256; // máscaras por quadro z14
const T14=()=>tam(14);
function mascaras(q){const C=(f)=>{const c=document.createElement('canvas');c.width=c.height=MR;const g=c.getContext('2d',{willReadFrequently:true});g.globalCompositeOperation='lighter';f(g);return g.getImageData(0,0,MR,MR).data};const pol=(g,camada,cor,fil)=>{const l=q.L[camada];if(!l)return;const e=MR/l.e;for(const o of l.f){if(o.t!=3)continue;const c=cor(o.p);if(!c)continue;g.fillStyle=c;g.beginPath();for(const r of o.g){for(let i=0;i<r.length;i+=2)i?g.lineTo(r[i]*e,r[i+1]*e):g.moveTo(r[i]*e,r[i+1]*e);g.closePath()}g.fill('evenodd')}};
 q.a=C(g=>{pol(g,'water',p=>p.class=='ocean'?'#f00':p.class=='swimming_pool'||p.brunnel=='tunnel'?0:'#0f0');pol(g,'landcover',p=>p.class=='rock'||p.subclass=='bare_rock'?'#00f':0)});
 q.b=C(g=>{pol(g,'landcover',p=>p.class=='wood'?'#0f0':p.class=='sand'?'#f00':p.class=='grass'||p.class=='wetland'?'#070':0);pol(g,'landuse',p=>/school|hospital|college|university|cemetery|stadium|pitch|railway|military|zoo|playground|track|garden/.test(p.class||'')?'#00f':0);pol(g,'park',p=>0)})}
const lagoNivel=new Map();
function lagos(q){q.lagos=[];const l=q.L.water;if(!l)return;const e=T14()/l.e;for(const o of l.f){if(o.t!=3||o.p.class=='ocean'||o.p.class=='swimming_pool'||o.p.brunnel=='tunnel')continue;let x0=1e9,z0=1e9,x1=-1e9,z1=-1e9;const hs=[];for(const r of o.g)for(let i=0;i<r.length;i+=2){const x=r[i]*e,z=r[i+1]*e;x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);hs.push(dem(q.x+x,q.z+z))}hs.sort((a,b)=>a-b);let y=hs[Math.floor(hs.length*.3)];const id=o.p.id;if(id!=null&&o.p.class!='river'){if(lagoNivel.has(id))y=lagoNivel.get(id);else lagoNivel.set(id,y)}q.lagos.push({x0,z0,x1,z1,y:Math.max(.4,y),o,e,s:o.p.intermittent})}q.lagos.sort((a,b)=>(a.x1-a.x0)*(a.z1-a.z0)-(b.x1-b.x0)*(b.z1-b.z0))}
export async function carregaQuad(tx,ty){const k=tx+'_'+ty;if(quad.has(k))return quad.get(k).pr;const q={tx,ty,k,o:O.x};quad.set(k,q);q.pr=(async()=>{if(!URL_V){const j=await baixa('https://tiles.openfreemap.org/planet','json');URL_V=j?.tiles?.[0]||null}const b=URL_V?await baixa(URL_V.replace('{z}',14).replace('{x}',tx).replace('{y}',ty),'arrayBuffer'):null;if(q.o!=O.x)return null;[q.x,q.z]=origem(tx,ty,14);try{q.L=b&&b.byteLength?mvt(b):{}}catch(e){console.warn('mapa',e);q.L={}}mascaras(q);lagos(q);q.pronto=true;return q})();return q.pr}
let uq=null;const emQuad=(x,z)=>{const t=T14();if(uq&&uq.pronto&&x>=uq.x&&z>=uq.z&&x<uq.x+t&&z<uq.z+t)return uq;const q=quad.get(ladX(x,14)+'_'+ladZ(z,14));if(q&&q.pronto){uq=q;return q}return null};
export {emQuad};export const soltaUq=()=>uq=null;
const le=(A,q,x,z,c)=>{const t=T14(),fx=lim((x-q.x)/t*MR-.5,0,MR-1.001),fz=lim((z-q.z)/t*MR-.5,0,MR-1.001),i=fx|0,j=fz|0,u=fx-i,v=fz-j,k=(j*MR+i)*4+c,d=A;return mix(mix(d[k],d[k+4],u),mix(d[k+MR*4],d[k+MR*4+4],u),v)/255};
// distância até o mar na janela 3x3
const M={n:MR*3,ok:false};
export function distMar(tx,ty){const n=M.n,m=new Uint8Array(n*n);let tem=false,terra=false;for(let b=0;b<3;b++)for(let a=0;a<3;a++){const q=quad.get(tx-1+a+'_'+(ty-1+b));for(let j=0;j<MR;j++)for(let i=0;i<MR;i++){let v=0;if(q?.pronto)v=q.a[(j*MR+i)*4]>127?1:0;m[(b*MR+j)*n+a*MR+i]=v;if(v)tem=true;else terra=true}}
 M.sd=new Float32Array(n*n);if(!tem){M.sd.fill(9999)}else if(!terra){M.sd.fill(-999)}else{const f=(alvo)=>{const d=new Float32Array(n*n).fill(1e5);for(let i=0;i<n*n;i++)if(m[i]==alvo)d[i]=0;const D2=1.4142;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=j*n+i;if(i)d[k]=Math.min(d[k],d[k-1]+1);if(j){d[k]=Math.min(d[k],d[k-n]+1);if(i)d[k]=Math.min(d[k],d[k-n-1]+D2);if(i<n-1)d[k]=Math.min(d[k],d[k-n+1]+D2)}}for(let j=n-1;j>=0;j--)for(let i=n-1;i>=0;i--){const k=j*n+i;if(i<n-1)d[k]=Math.min(d[k],d[k+1]+1);if(j<n-1){d[k]=Math.min(d[k],d[k+n]+1);if(i<n-1)d[k]=Math.min(d[k],d[k+n+1]+D2);if(i)d[k]=Math.min(d[k],d[k+n-1]+D2)}}return d};const a=f(1),b=f(0),p=T14()/MR;for(let i=0;i<n*n;i++)M.sd[i]=(a[i]-b[i]+(m[i]?.5:-.5))*p}
 [M.x,M.z]=origem(tx-1,ty-1,14);M.w=T14()*3;M.o=O.x;M.ok=true;M.tem=tem;const h=new Uint16Array(n*n);for(let i=0;i<n*n;i++)h[i]=T.DataUtils.toHalfFloat(lim(M.sd[i],-2000,2000));const t=new T.DataTexture(h,n,n,T.RedFormat,T.HalfFloatType);t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;U.tSd.value?.dispose();U.tSd.value=t;U.uSd.value.set(M.x,M.z,M.w)}
export function mar(x,z){if(!M.ok||M.o!=O.x)return 9999;const n=M.n,fx=(x-M.x)/M.w*n-.5,fz=(z-M.z)/M.w*n-.5;if(fx<0||fz<0||fx>n-1.01||fz>n-1.01)return dem(x,z)<-.5?-400:9999;const i=fx|0,j=fz|0,u=fx-i,v=fz-j,k=j*n+i,s=M.sd;return mix(mix(s[k],s[k+1],u),mix(s[k+n],s[k+n+1],u),v)}
export function praia(x,z,alvo){for(let k=0;k<80;k++){const s=mar(x,z);if(Math.abs(s)>3000)break;const e=14,a=(mar(x+e,z)-mar(x-e,z))/28,b=(mar(x,z+e)-mar(x,z-e))/28,l=Math.hypot(a,b)||1,d=lim(alvo-s,-60,60)*.7;x+=a/l*d;z+=b/l*d}return[x,z]}
export function rumoMar(x,z){const e=40,a=mar(x+e,z)-mar(x-e,z),b=mar(x,z+e)-mar(x,z-e);return Math.atan2(-a,-b)}
// ---- vias (para o chão e para as casas)
export const CS=48,vias=new Map();
export function addVia(s,q){const w=s.w+16,x0=Math.min(s.a,s.c)-w,x1=Math.max(s.a,s.c)+w,z0=Math.min(s.b,s.d)-w,z1=Math.max(s.b,s.d)+w;for(let i=Math.floor(x0/CS);i<=Math.floor(x1/CS);i++)for(let j=Math.floor(z0/CS);j<=Math.floor(z1/CS);j++){const k=i*65536+j;(vias.get(k)||vias.set(k,[]).get(k)).push(s)}}
export function viaPerto(x,z,fil){const L=vias.get(Math.floor(x/CS)*65536+Math.floor(z/CS));let bd=1e9,b=null;if(L)for(const s of L){if(fil&&!fil(s))continue;const ux=s.c-s.a,uz=s.d-s.b,t=lim(((x-s.a)*ux+(z-s.b)*uz)/(ux*ux+uz*uz||1),0,1),d=Math.hypot(x-s.a-ux*t,z-s.b-uz*t)-s.w;if(d<bd){bd=d;b=s}}return[bd,b]}
export const S={rocha:0,urb:0,via:99,agua:-99,sd:0,verde:.3,areia:0,obra:0,rio:0};
export const urbano={f:()=>0};
export const relevos=[]; // peças que levantam o chão
export function H(x,z){S.rocha=S.urb=S.areia=S.obra=S.rio=0;S.via=99;S.agua=-99;S.verde=.3;let y=dem(x,z);const sd=S.sd=mar(x,z),q=emQuad(x,z),v=verdeSat(x,z);if(v>=0)S.verde=v;
 if(sd<-30){S.agua=0;return Math.max(-30,Math.min(-1,(sd-5)*.05))+noise(x*.02,z*.02)*.4}
 let n=1;if(q){S.rocha=le(q.a,q,x,z,2);const w=le(q.b,q,x,z,1);if(w>S.verde)S.verde=mix(S.verde,Math.max(S.verde,w*.85),.6);S.areia=le(q.b,q,x,z,0);S.obra=le(q.b,q,x,z,2);const vv=viaPerto(x,z);S.via=vv[0];S.urb=urbano.f(q,x,z);n=ss(1,14,S.via)*(1-S.urb*.85)}
 y+=(noise(x*.021,z*.021+5)*.9+noise(x*.09,z*.09)*.22)*n;
 if(S.rocha>.02){const r=S.rocha*n,f=ss(.15,.9,S.rocha),a=noise(x*.013,z*.013),b=1-Math.abs(noise(x*.03,z*.03+3))*2;y+=r*(f*7+a*9+b*4+noise(x*.11,z*.11)*1.2)}
 for(const f of relevos){const d=Math.hypot(x-f.x,z-f.z);if(d<f.r)y+=f.h*(1-ss(0,f.r,d))}
 if(q)for(const l of q.lagos){const X=x-q.x,Z=z-q.z;if(X<l.x0-70||X>l.x1+70||Z<l.z0-70||Z>l.z1+70)continue;const w=le(q.a,q,x,z,1);if(w>.02){const k=ss(.3,.85,w);y=mix(Math.max(y,l.y+.15),l.y-.5-2.4*ss(.7,1,w),k);if(w>.5)S.agua=l.y;S.areia=Math.max(S.areia,ss(.02,.3,w)*.75)}else y=Math.max(y,Math.min(y+3,l.y+.25));break}
 if(sd<900){const p=sd<5?(sd-5)*.06:Math.min((sd-5)*.05,2.2+sd*.004);y=mix(p,Math.max(y,.9),ss(4,90,sd));S.areia=Math.max(S.areia,1-ss(34,60,sd));if(sd<0)S.agua=0}
 return y}
export const verde=(x,z)=>S.verde,areia=(x,z)=>S.areia;
// ---- texturas geradas
export function canvasTex(w,h,f,o={}){const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;if(!o.linear)t.colorSpace=T.SRGBColorSpace;return t}
export let texRuido;
function fazRuido(){const n=512,d=new Uint8Array(n*n*4),fb=(x,z,p,o)=>{let s=0,a=.5;for(let i=0;i<o;i++){s+=a*noise(x*p/n+i*17*0,z*p/n,p);p*=2;a*=.55}return s};
 for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k+=4){d[k]=lim(128+fb(i,j,16,4)*190,0,255);d[k+1]=lim(128+fb(i+77,j+31,4,6)*170,0,255);const r=1-Math.abs(fb(i+200,j+90,6,5))*2.6;d[k+2]=lim(r*255,0,255);d[k+3]=lim(128+fb(i+11,j+300,64,2)*200,0,255)}
 texRuido=new T.DataTexture(d,n,n);texRuido.wrapS=texRuido.wrapT=T.RepeatWrapping;texRuido.magFilter=T.LinearFilter;texRuido.minFilter=T.LinearMipmapLinearFilter;texRuido.generateMipmaps=true;texRuido.anisotropy=8;texRuido.needsUpdate=true}
// ---- céu
export const U={uO:{value:new T.Vector2()},tSat:{value:null},tSatB:{value:null},uSat:{value:new T.Vector3(0,0,1)},uSatB:{value:new T.Vector3(0,0,1)},uSd:{value:new T.Vector3(0,0,1)},uSol:{value:new T.Vector3(0,1,0)},uZen:{value:new T.Color()},uHor:{value:new T.Color()},uCorSol:{value:new T.Color()},uChao:{value:new T.Color()},uT:{value:0},uNoite:{value:0},tN:{value:null},tSd:{value:null},uFog:{value:.0002},uW:{value:1}};
const CEU=`uniform vec3 uSol,uZen,uHor,uCorSol,uChao;uniform float uT,uNoite,uFog;uniform sampler2D tN;
vec3 ceu(vec3 d){float y=max(d.y,0.);vec3 c=mix(uHor,uZen,1.-exp(-y*3.4*smoothstep(-.03,.2,y)));float s=max(dot(d,uSol),0.);c+=uCorSol*(pow(s,6.)*.07+pow(s,48.)*.16+pow(s,400.)*.5);return c;}`;
export function fazCeu(){const g=new T.SphereGeometry(1,48,32),m=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,uniforms:U,vertexShader:`varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,
 fragmentShader:CEU+`varying vec3 vD;
 float nuv(vec2 p){vec2 v=vec2(uT*.0011,uT*.0004);float a=texture2D(tN,p*.055+v).g,b=texture2D(tN,p*.19+v*2.1).g,c=texture2D(tN,p*.73+v*3.).r;return a*.62+b*.28+c*.13;}
 void main(){vec3 d=normalize(vD);vec3 c=ceu(d);float s=max(dot(d,uSol),0.);c+=uCorSol*smoothstep(.99985,.99995,s)*30.;
 if(uNoite>.01&&d.y>0.){vec2 e=vec2(atan(d.x,d.z)*3.,d.y*4.);float n=texture2D(tN,e*2.3).a*texture2D(tN,e*3.1+.4).a;c+=vec3(.9,.95,1.)*smoothstep(.52,.75,n)*uNoite*.6*smoothstep(0.,.25,d.y);}
 if(d.y>.015){vec2 p=d.xz/(d.y+.11);float n=nuv(p),k=smoothstep(.545,.70,n);vec2 l=uSol.xz/(uSol.y+.3)*.16;float o=smoothstep(.5,.78,nuv(p+l));vec3 lz=uHor*.75+uCorSol*(.62-.48*o);lz*=1.05-.35*smoothstep(.62,.8,n);k*=smoothstep(.015,.16,d.y)*.94;c=mix(c,lz,k);}
 if(d.y<0.)c=mix(uHor,uChao,1.-smoothstep(-.2,0.,d.y));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});const o=new T.Mesh(g,m);o.frustumCulled=false;o.renderOrder=-10;return o}
const PAL=[[-.25,[.010,.020,.055],[.035,.055,.11],[.10,.14,.24],0],[-.06,[.03,.05,.16],[.30,.17,.17],[.7,.25,.12],.25],[.05,[.08,.15,.38],[1.05,.50,.22],[2.8,1.1,.38],1],[.24,[.09,.23,.60],[.80,.68,.54],[3.9,2.8,1.7],1],[.6,[.075,.23,.62],[.50,.68,.86],[4.2,3.8,3.2],1],[1.01,[.065,.21,.60],[.47,.67,.88],[4.4,4.05,3.55],1]];
export function hora(h){const a=(h-6)/12*Math.PI,e=Math.sin(a);U.uSol.value.set(Math.cos(a)*.93,e,-.3+.12*e).normalize();const y=U.uSol.value.y;let i=0;while(i<PAL.length-2&&y>PAL[i+1][0])i++;const A=PAL[i],B=PAL[i+1],t=lim((y-A[0])/(B[0]-A[0]),0,1),m=k=>A[k].map((v,q)=>mix(v,B[k][q],t));U.uZen.value.setRGB(...m(1));U.uHor.value.setRGB(...m(2));U.uCorSol.value.setRGB(...m(3));U.uNoite.value=1-ss(-.16,.05,y);const l=ss(-.1,.4,y);U.uChao.value.setRGB(.17*l+.014,.125*l+.015,.08*l+.02);return y}
// ---- terreno
export function matTerra(){const m=new T.MeshStandardMaterial({roughness:.96,metalness:0});m.onBeforeCompile=s=>{Object.assign(s.uniforms,{tN:U.tN,tSat:U.tSat,tSatB:U.tSatB,uSat:U.uSat,uSatB:U.uSatB});
 s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 bio;varying vec4 vB;varying vec3 vW;varying vec3 vNw;').replace('#include <begin_vertex>','#include <begin_vertex>\nvB=bio;vW=(modelMatrix*vec4(position,1.)).xyz;vNw=normalize(mat3(modelMatrix)*objectNormal);');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
 varying vec4 vB;varying vec3 vW;varying vec3 vNw;uniform sampler2D tN,tSat,tSatB;uniform vec3 uSat,uSatB;float gB,gM;vec3 L(float r,float g,float b){return pow(vec3(r,g,b)/255.,vec3(2.2));}`)
 .replace('#include <map_fragment>',`
 vec3 nw=normalize(vNw);float inc=1.-nw.y;float dist=length(vViewPosition);
 vec2 q=vW.xz;vec4 a=texture2D(tN,q*.21),b=texture2D(tN,q*.031),c=texture2D(tN,q*.0047),mm=texture2D(tN,q*.0011);
 vec2 pv=abs(nw.x)>abs(nw.z)?vW.zy:vW.xy;vec4 r1=texture2D(tN,pv*vec2(.05,.035)),r2=texture2D(tN,pv*.26);
 float perto=exp(-dist*.012);
 float vd=clamp(vB.x+(b.g-.5)*.5+(c.g-.5)*.5,0.,1.);
 vec3 solo=mix(L(150.,104.,70.),L(188.,150.,108.),b.g);solo=mix(solo,L(150.,84.,52.),smoothstep(.5,.75,c.g)*.6);
 vec3 seco=mix(L(164.,146.,94.),L(136.,126.,78.),a.r);
 vec3 mato=mix(L(74.,92.,42.),L(108.,120.,56.),a.g);vec3 mata=mix(L(34.,58.,26.),L(66.,92.,38.),b.b*.6+a.r*.4);
 vec3 cor=mix(solo,seco,smoothstep(.36,.74,b.r*.75+a.g*.3+vd*.25));
 cor=mix(cor,mato,smoothstep(.24,.55,vd+(a.r-.5)*.25));cor=mix(cor,mata,smoothstep(.55,.85,vd));
 // copa distante da caatinga
 float copa=smoothstep(.50,.62,b.a*.5+b.r*.5)*(1.-perto)*(1.-vB.w)*(1.-vB.y);cor=mix(cor,mix(L(92.,92.,56.),L(40.,62.,28.),vd),copa*.75);
 float ar=smoothstep(.28,.62,vB.y+(b.g-.5)*.35);vec3 sand=mix(L(203.,181.,146.),L(224.,206.,174.),b.g);cor=mix(cor,sand,ar);
 float molh=(1.-smoothstep(.02,.42,vW.y))*ar;cor=mix(cor,cor*.52,molh);
 cor=mix(cor,mix(L(170.,150.,120.),L(140.,120.,95.),a.g),vB.w*.8);
 float rk=max(vB.z*mix(1.,smoothstep(.10,.30,inc),smoothstep(.3,.6,vB.y)),smoothstep(.30,.50,inc+(r1.g-.5)*.25)*(1.-ar*.9));
 vec4 r3=texture2D(tN,vec2(pv.x*.045,pv.y*.004));vec3 pedra=mix(L(122.,113.,103.),L(172.,158.,140.),smoothstep(.3,.7,r1.g));pedra=mix(pedra,L(74.,69.,66.),smoothstep(.5,.68,r3.g)*.62);pedra=mix(pedra,L(88.,78.,68.),smoothstep(.72,.9,r1.b)*.4);pedra*=.84+.32*r2.r;
 float fal=vB.z*smoothstep(.3,.6,vB.y);float est=vW.y*.16+(r1.g-.5)*1.3;vec3 lat=mix(L(196.,92.,52.),L(222.,150.,96.),smoothstep(.2,.8,fract(est)));lat=mix(lat,L(238.,214.,184.),smoothstep(.72,.95,sin(est*2.4)*.5+.5));lat=mix(lat,L(160.,58.,38.),smoothstep(.6,.9,sin(est*1.7+2.)*.5+.5)*.7);lat*=.82+.36*r2.r;
 // cor real do satélite
 {vec2 ua=(vW.xz-uSat.xy)/uSat.z,ub=(vW.xz-uSatB.xy)/uSatB.z;vec2 ea=min(ua,1.-ua),eb=min(ub,1.-ub);float ka=uSat.z>2.?smoothstep(0.,.04,min(ea.x,ea.y)):0.,kb=uSatB.z>2.?smoothstep(0.,.02,min(eb.x,eb.y)):0.;
 vec3 sB=texture2D(tSatB,ub).rgb,sA=texture2D(tSat,ua).rgb;vec3 st=mix(sB,sA,ka);float k=max(ka,kb);st=pow(st,vec3(.86))*1.22;float det=.62+.5*a.a+.26*b.g;vec3 perc=mix(st*det,cor*mix(vec3(1.),st/max(.03,dot(st,vec3(.33)))*.62+.1,.55),perto*.62);cor=mix(cor,perc,k*(1.-vB.w*.45));cor=mix(cor,cor*.52,molh);}
 cor=mix(cor,mix(pedra,lat,fal),rk*mix(.55,.92,perto));
 cor*=.86+.28*mix(a.a*.5+a.r*.5,.5,1.-perto)+.0;cor*=.88+.24*mm.g;
 diffuseColor.rgb=cor;gM=molh;
 gB=mix((a.r*.5+a.a*.35)*mix(.24,.13,ar),r2.g*.5+r1.g*1.1,rk)*exp(-dist*.02);
 // marcas do vento na areia
 gB+=ar*(1.-molh)*(1.-rk)*.05*sin(dot(q,vec2(5.,3.1))+a.g*9.+b.g*14.)*exp(-dist*.05);`)
 .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(roughness,.28,gM);')
 .replace('#include <normal_fragment_maps>',`{vec3 vp=-vViewPosition;vec3 sx=dFdx(vp),sy=dFdy(vp);vec3 R1=cross(sy,normal),R2=cross(normal,sx);float dt=dot(sx,R1);vec3 g=sign(dt)*(dFdx(gB)*R1+dFdy(gB)*R2);normal=normalize(abs(dt)*normal-g);}`)};return m}
const SG=32,FOLHA=128;let idx;
function indices(){const n=SG+1,o=[];for(let j=0;j<SG;j++)for(let i=0;i<SG;i++){const a=j*n+i;o.push(a,a+n,a+1,a+1,a+n,a+n+1)}
 let b=n*n;const borda=[[],[],[],[]];for(let i=0;i<n;i++){borda[0].push(i);borda[1].push((n-1)*n+i);borda[2].push(i*n);borda[3].push(i*n+n-1)}
 borda.forEach((l,k)=>{for(let i=0;i<SG;i++){const a=l[i],c=l[i+1],d=b+i,e=b+i+1;(k==0||k==3)?o.push(a,c,d,c,e,d):o.push(a,d,c,c,d,e)}b+=n});idx=new T.BufferAttribute(new Uint16Array(o),1);idx.borda=borda}
export class Terreno{constructor(cena){this.g=new T.Group();cena.add(this.g);this.m=matTerra();this.nos=new Map();this.q=[];this.f=0;indices()}
 malha(no){const n=SG+1,p=n+2,st=no.s/SG,h=new Float32Array(p*p),B=new Float32Array(p*p*4),x0=no.x-no.s/2-st,z0=no.z-no.s/2-st;
  for(let j=0,k=0;j<p;j++)for(let i=0;i<p;i++,k++){const x=x0+i*st,z=z0+j*st;S.rio=0;h[k]=H(x,z);let a=S.areia;a=Math.max(a,S.rio||0);B[k*4]=S.verde;const ub=S.urb;B[k*4+1]=a*(1-ub);B[k*4+2]=S.rocha;B[k*4+3]=ub}
  const t=n*n+4*n,P=new Float32Array(t*3),Q=new Float32Array(t*3),C=new Float32Array(t*4);let lo=1e9,hi=-1e9;
  for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){const o=(j+1)*p+i+1,y=h[o];lo=Math.min(lo,y);hi=Math.max(hi,y);P[k*3]=i*st-no.s/2;P[k*3+1]=y;P[k*3+2]=j*st-no.s/2;let a=h[o-1]-h[o+1],c=h[o-p]-h[o+p],b=2*st,l=Math.hypot(a,b,c);Q[k*3]=a/l;Q[k*3+1]=b/l;Q[k*3+2]=c/l;for(let e=0;e<4;e++)C[k*4+e]=B[o*4+e]}
  let b=n*n;for(const l of idx.borda)for(const a of l){for(let e=0;e<3;e++){P[b*3+e]=P[a*3+e];Q[b*3+e]=Q[a*3+e]}P[b*3+1]-=st*1.6+1;for(let e=0;e<4;e++)C[b*4+e]=C[a*4+e];b++}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(Q,3));g.setAttribute('bio',new T.BufferAttribute(C,4));g.setIndex(idx);g.boundingSphere=new T.Sphere(new T.Vector3(0,(lo+hi)/2,0),Math.hypot(no.s*.71,(hi-lo)/2+st*2));
  const m=new T.Mesh(g,this.m);m.position.set(no.x,0,no.z);m.receiveShadow=true;m.castShadow=no.s<200;m.visible=false;m.matrixAutoUpdate=false;m.updateMatrix();this.g.add(m);no.m=m}
 no(x,z,s){const k=x+'_'+z+'_'+s;let n=this.nos.get(k);if(!n)this.nos.set(k,n={x,z,s,k});n.f=this.f;return n}
 visita(n,c,alt,q){const dx=Math.max(0,Math.abs(c.x-n.x)-n.s/2),dz=Math.max(0,Math.abs(c.z-n.z)-n.s/2),d=Math.hypot(dx,dz,alt*.8);
  if(n.s>FOLHA&&d<n.s*q){const o=n.s/4,f=[[-o,-o],[o,-o],[-o,o],[o,o]].map(v=>this.no(n.x+v[0],n.z+v[1],n.s/2));let ok=true;for(const k of f)if(!k.m){ok=false;this.q.push([d/n.s,k])}if(ok||!n.m){for(const k of f)this.visita(k,c,alt,q);if(n.m)n.m.visible=false;return}}
  if(n.m){n.m.visible=true;if(n.velho)this.q.push([d/n.s+.5,n])}else this.q.push([-1,n])}
 atualiza(c,alt,ms,q=1.35){this.f++;this.q.length=0;for(const n of this.nos.values())if(n.m)n.m.visible=false;{const Z=RAIZ,i=Math.round(c.x/Z),j=Math.round(c.z/Z);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)this.visita(this.no((i+a)*Z,(j+b)*Z,Z),c,alt,q)}this.q.sort((a,b)=>a[0]-b[0]);const t=performance.now();let f=0;for(const[,n]of this.q){if(!n.m||n.velho){if(n.m){this.g.remove(n.m);n.m.geometry.setIndex(null);n.m.geometry.dispose()}this.malha(n);n.m.visible=true;n.velho=false;f++}if(performance.now()-t>ms)break}
  if(this.nos.size>520)for(const[k,n]of this.nos)if(n.f<this.f-90){if(n.m){this.g.remove(n.m);n.m.geometry.setIndex(null);n.m.geometry.dispose()}this.nos.delete(k)}return this.q.length-f}
 suja(x0,z0,x1,z1){for(const n of this.nos.values()){const h=n.s/2+n.s/8;if(n.m&&n.x+h>x0&&n.x-h<x1&&n.z+h>z0&&n.z-h<z1)n.velho=true}}
 limpa(){for(const n of this.nos.values())if(n.m){this.g.remove(n.m);n.m.geometry.setIndex(null);n.m.geometry.dispose()}this.nos.clear()}}
// ---- água
function matAgua(lago,cor){return new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:true,uniforms:{...U,uCor:{value:new T.Color(...cor)}},defines:lago?{LAGO:1}:{},vertexShader:`varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:CEU+`uniform sampler2D tSd;uniform vec3 uSd;uniform vec3 uCor;varying vec3 vW;
 vec2 on(vec2 p,float e){vec2 k=vec2(e,0.);float a=texture2D(tN,p).r;return vec2(texture2D(tN,p+k).r-a,texture2D(tN,p+k.yx).r-a);}
 void main(){vec3 v=cameraPosition-vW;float d=length(v);v/=d;vec2 p=vW.xz;float lj=exp(-d*.004);
 vec2 g=on(p*.012+uT*vec2(.004,.0025),.006)*1.1+on(p*.045+uT*vec2(-.009,.011),.006)*.9*mix(.35,1.,lj)+on(p*.17+uT*vec2(.03,.02),.006)*.8*lj;
 #ifdef LAGO
 g*=.35;float sd=-60.;float alfa=.93;
 #else
 vec2 us=(p-uSd.xy)/uSd.z;vec2 es=min(us,1.-us);float sd=mix(-400.,texture2D(tSd,clamp(us,0.,1.)).r,smoothstep(0.,.03,min(es.x,es.y)));float alfa=(1.-smoothstep(-20.,.5,sd))*.42+.56;
 #endif
 vec3 n=normalize(vec3(-g.x*1.5,1.,-g.y*1.5));float ln=clamp(dot(n,v),0.,1.);float F=.02+.62*pow(1.-clamp(ln+.07,0.,1.),4.2);
 vec3 r=reflect(-v,n);r.y=abs(r.y);vec3 rf=ceu(normalize(r+vec3(0.,.22,0.)));
 float luz=dot(uCorSol,vec3(.33))*max(uSol.y,0.)*.28+dot(uHor,vec3(.33))*.25;
 float z=clamp(-sd*.05,0.,30.);vec3 agua=uCor*luz;
 #ifndef LAGO
 agua=mix(vec3(.09,.60,.52),vec3(.010,.23,.29),1.-exp(-z*.40));agua=mix(agua,vec3(.006,.10,.20),1.-exp(-z*.07));agua*=luz;
 #endif
 vec3 c=mix(agua,rf,F);vec3 h=normalize(uSol+v);c+=uCorSol*pow(max(dot(n,h),0.),mix(90.,420.,lj))*.9*step(0.,uSol.y);
 #ifndef LAGO
 float q=texture2D(tN,p*.02).g;float fz=sd+q*9.;float on1=sin(fz*.42+uT*.85);float cr=smoothstep(.80,1.,on1)*smoothstep(-34.,-7.,sd)*(1.-smoothstep(-3.,2.,sd));float bo=smoothstep(-4.5,-.5,sd+sin(uT*.6+q*8.)*1.8);
 float esp=max(cr*.95,bo)*smoothstep(.36,.62,texture2D(tN,p*.16+uT*.01).r*.6+texture2D(tN,p*.05).b*.45);esp*=exp(-d*.0009);c=mix(c,vec3(1.)*luz*2.6,esp);alfa=max(max(alfa,F),esp);alfa*=1.-smoothstep(.5,3.5,sd+sin(uT*.6+q*8.)*1.5);
 #endif
 float fg=1.-exp(-d*d*uFog*uFog);c=mix(c,uHor,fg);alfa=mix(alfa,1.,fg);gl_FragColor=vec4(c,alfa);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`})}
export function fazMar(cena){const g=new T.RingGeometry(.0001,1,64,26).rotateX(-Math.PI/2);{const p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),l=Math.hypot(x,z),k=Math.pow(l,4)/l;p.setXYZ(i,x*k,0,z*k)}}const m=new T.Mesh(g,matAgua(false,[0,0,0]));m.scale.set(60000,1,60000);m.frustumCulled=false;m.renderOrder=2;cena.add(m);return m}
let mL,mR;export function matLago(rio){mL??=matAgua(true,[.05,.13,.13]);mR??=matAgua(true,[.10,.13,.09]);return rio?mR:mL}
export function iniciaTex(){fazRuido();U.tN.value=texRuido;const p=new T.DataTexture(new Uint8Array([150,120,90,255]),1,1);p.colorSpace=T.SRGBColorSpace;p.needsUpdate=true;U.tSat.value=U.tSatB.value=p}
