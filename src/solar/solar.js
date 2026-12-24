/**
 * Sonnensystem für den Uhr-Stil „Orbit“: Die Sonne fliegt durchs Weltall und nimmt neun Planeten mit
 * (samt Pluto). Jeder zieht einen Schweif hinter sich her, der sich zu einer Spirale windet, weil jeder
 * Punkt des Schweifs im All stehen bleibt, während das System weiterfliegt.
 *
 * Echt sind die Stellung der Planeten beim Öffnen, Neigung und Form der Bahnen (nur Merkur und Pluto sind
 * etwas runder) und die Flugrichtung um die Milchstraße, rund 60° zur Bahnebene. Abstände, Größen und
 * Umlaufzeiten sind gestaucht, sonst wäre nichts zu sehen. Gezeichnet wird mit WebGL ohne Bilddateien.
 */

/* T Umlauf in Tagen, L mittlere Länge J2000, w Perihel, N Knoten, i Neigung (Grad), e Exzentrizität,
   a Bahnradius und r Größe auf dem Bildschirm (gestaucht) */
export const PLANETS = [
    {name: "Merkur", tilt: 0.03, a: .8, r: .07, T: 87.969, L: 252.25, w: 77.46, N: 48.33, i: 7, e: .2, color: "#c9bcae", year: "88 Tage"},
    {name: "Venus", tilt: 3, a: 1.12, r: .11, T: 224.701, L: 181.98, w: 131.53, N: 76.68, i: 3.39, e: .007, color: "#f5cf86", year: "225 Tage"},
    {name: "Erde", tilt: 23.4, a: 1.48, r: .115, T: 365.256, L: 100.47, w: 102.95, N: 0, i: 0, e: .017, color: "#4fa3ff", year: "1 Jahr"},
    {name: "Mars", tilt: 25, a: 1.86, r: .085, T: 686.98, L: 355.43, w: 336.04, N: 49.58, i: 1.85, e: .093, color: "#ff6a3c", year: "1,9 Jahre"},
    {name: "Jupiter", tilt: 3, a: 2.7, r: .3, T: 4332.59, L: 34.4, w: 14.75, N: 100.56, i: 1.3, e: .048, color: "#eab083", year: "12 Jahre"},
    {name: "Saturn", tilt: 26.7, a: 3.6, r: .24, T: 10759.2, L: 49.94, w: 92.43, N: 113.72, i: 2.49, e: .056, color: "#f3da9b", year: "29 Jahre"},
    {name: "Uranus", tilt: 98, a: 4.5, r: .17, T: 30688.5, L: 313.23, w: 170.96, N: 74.23, i: .77, e: .047, color: "#84ecec", year: "84 Jahre"},
    {name: "Neptun", tilt: 28, a: 5.35, r: .165, T: 60182, L: 304.88, w: 44.97, N: 131.72, i: 1.77, e: .009, color: "#4d70ff", year: "165 Jahre"},
    {name: "Pluto", tilt: 120, a: 6.0, r: .06, T: 90560, L: 238.93, w: 224.07, N: 110.3, i: 17.16, e: .2, color: "#e6a9c9", year: "248 Jahre"},
];
const SATURN = 5, SUN_RADIUS = .42;

/** Blickwinkel. v: Flugrichtung im Bild (rechts, oben, zum Betrachter), roll: Drehung um sie, d: Abstand, o: Versatz */
export const VIEWS = {
    tilted: { v: [-.8, .3, .5], roll: 240, d: 19.5, o: [-.07, .02] },
    side: { v: [-1, .14, .16], roll: 245, d: 21, o: [-.22, .02] },
    front: { v: [-.12, .2, .97], roll: 200, d: 17, o: [.02, -.04] },
    behind: { v: [-.72, .3, -.6], roll: 240, d: 22, o: [-.12, .02] },
};
/** Schweiflänge und Fluggeschwindigkeit (Einheiten der Szene pro Sekunde) */
export const TAILS = { short: .3, medium: .6, long: 1.1 };
export const SPEEDS = { slow: .15, medium: .3, fast: .6 };

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const HOME_AFTER_MS = 7000, PLANET_HOME_AFTER_MS = 14000, FLIGHT_S = 2.2;
const BOX = 46; // Kantenlänge des Würfels, in dem sich die nahen Sterne wiederholen

// ---- Shader ----

const HEAD = `precision highp float;uniform mat3 uR;uniform vec3 uT;uniform float uD;uniform vec2 uF,uO,uS;
vec3 cam(vec3 p){vec3 c=uR*(p-uT);c.z-=uD;return c;}
vec4 proj(vec3 c){float w=-c.z;return vec4(uF*c.xy+uO*w,(-1.0002)*c.z-.02,w);}`;
const NOISE = `float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){x+=vec3(11.3,47.7,83.1);vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const BB = `attribute vec2 a;uniform vec3 uP;uniform float uRad,uMinPx;varying vec2 q;varying float px;
void main(){vec3 c=cam(uP);float r=max(uRad,uMinPx*-c.z/(uF.y*uS.y*.5));px=r*uF.y/max(-c.z,.01)*uS.y*.5;q=a;c.xy+=a*r;gl_Position=proj(c);}`;
const PROGRAMS = {
    // Schweif: Band entlang der zurückliegenden Bahn. Jeder Punkt bleibt im All stehen, das System fliegt weiter
    trail: [`attribute vec2 a;uniform vec3 uE,uL,uX,uY;uniform float uTurn,uW,uMin,uR0;varying float q,s,k;
vec3 at(float t){float m=uE.z-uTurn*t,v=m+2.*uE.y*sin(m)+1.25*uE.y*uE.y*sin(2.*m),r=uE.x*(1.-uE.y*uE.y)/(1.+uE.y*cos(v));return r*(cos(v)*uX+sin(v)*uY)-uL*t;}
void main(){q=pow(a.x,1.3);s=a.y;vec3 c=cam(at(q)),d=cam(at(q+.002));k=smoothstep(.05,.6,-c.z)*smoothstep(uR0*.95,uR0*1.9+.0001,length(at(q)-at(0.)));c.z=min(c.z,-.05);d.z=min(d.z,-.05);
vec4 g=proj(c),e=proj(d);vec2 t=(e.xy/e.w-g.xy/g.w)*uS;float l=length(t);t=l>1e-5?t/l:vec2(1,0);
float w=max(uMin,uW*uF.y/g.w*uS.y*.5)*mix(1.,.35,q);g.xy+=vec2(-t.y,t.x)*s*w*2./uS*g.w;gl_Position=g;}`, `uniform vec3 uC;uniform float uA;varying float q,s,k;void main(){float f=exp(-s*s*4.5)-.011;float b=pow(max(1.-q,0.),1.35)*k*uA;vec3 c=mix(uC,vec3(1.),.55*exp(-q*30.));gl_FragColor=vec4(c*b*f,1.);}`],
    // Nahe Sterne: stehen still im All, das Sonnensystem fliegt an ihnen vorbei
    dust: [`attribute vec3 p;attribute vec3 a;uniform vec3 uV;uniform float uGo,uLen;varying vec2 s;varying float b;
void main(){vec3 c0=mod(p-uV*uGo+23.,46.)-23.;b=(1.-smoothstep(14.,22.,length(c0)))*a.z;vec3 c=cam(c0+uV*uLen*a.x),d=cam(c0-uV*uLen*a.x);
b*=smoothstep(.4,2.,-c.z)*smoothstep(.4,2.,-d.z);c.z=min(c.z,-.05);d.z=min(d.z,-.05);vec4 g=proj(c),e=proj(d);vec2 t=(g.xy/g.w-e.xy/e.w)*uS*a.x;float l=length(t);t=l>1e-4?t/l:vec2(1,0);
float w=clamp(.028*uF.y/g.w*uS.y*.5,.9*uS.y/400.,2.4*uS.y/400.);s=vec2(a.x,a.y);g.xy+=(t*a.x*w+vec2(-t.y,t.x)*a.y*w)*2./uS*g.w;gl_Position=g;}`, `varying vec2 s;varying float b;void main(){float f=exp(-s.y*s.y*4.)-.018;gl_FragColor=vec4(vec3(.86,.92,1.)*b*f,1.);}`],
    // Ferne Sterne und Milchstraße, unendlich weit weg
    far: [`attribute vec3 p;attribute vec4 a;varying vec4 c;void main(){vec3 d=uR*p;gl_Position=d.z<-.01?vec4(uF*d.xy-uO*d.z,0.,-d.z):vec4(2,2,2,1);gl_PointSize=a.w*uS.y/400.;c=vec4(a.rgb,a.w);}`, `varying vec4 c;void main(){vec2 q=gl_PointCoord*2.-1.;float f=1.-smoothstep(.3,1.,length(q));gl_FragColor=vec4(c.rgb*max(f,0.),1.);}`],
    // Lichtschein um Sonne und Planeten
    glow: [BB, `uniform vec3 uC;uniform float uK,uRays;varying vec2 q;void main(){float r=length(q);if(r>1.)discard;float f=(exp(-r*uK)-exp(-uK))*(1.-r);gl_FragColor=vec4(uC*f,1.);}`],
    // Sonne mit brodelnder Oberfläche
    sun: [BB, NOISE+`uniform mat3 uI;uniform float uTime;varying vec2 q;varying float px;void main(){float r=length(q);if(r>1.)discard;vec3 n=vec3(q,sqrt(1.-r*r)),p=uI*n;
float f=fbm(p*5.+uTime*.05+fbm(p*9.-uTime*.04)*1.3);vec3 c=mix(vec3(1.,.42,.06),vec3(1.,.9,.55),smoothstep(.28,.66,f));c=mix(c,vec3(1.,.97,.86),pow(n.z,1.5)*.62);c*=.72+.4*n.z;
float a=smoothstep(1.,1.-2./px,r);gl_FragColor=vec4(c*a,a);}`],
    // Planetenkugel, Oberfläche je nach Nummer uK, von der Sonne beleuchtet
    ball: [BB, NOISE+`uniform mat3 uI,uAx;uniform vec3 uSun,uC;uniform float uK;varying vec2 q;varying float px;
void main(){float r=length(q);if(r>1.)discard;vec3 n=vec3(q,sqrt(1.-r*r)),w=uI*n,p=uAx*w;vec3 c;float y=p.z,rim=0.;vec3 rc=vec3(.4,.65,1.);
float wob=fbm(p*vec3(3.,3.,7.));
if(uK<.5){float f=fbm(p*7.),g=fbm(p*19.);c=mix(vec3(.38,.34,.31),vec3(.82,.76,.69),f*.8+g*.4-.1);}
else if(uK<1.5){float f=fbm(vec3(p.xy*2.,p.z*5.)+wob*1.6);c=mix(vec3(.78,.55,.28),vec3(1.,.93,.74),smoothstep(.25,.7,f));rim=.35;rc=vec3(1.,.85,.5);}
else if(uK<2.5){float f=fbm(p*2.3+3.1)+.18*fbm(p*9.);vec3 land=mix(vec3(.12,.25,.1),vec3(.55,.45,.27),smoothstep(.35,.65,fbm(p*4.+9.)));c=mix(vec3(.03,.15,.42),land,smoothstep(.555,.585,f));c=mix(c,vec3(.95),smoothstep(.86,.92,abs(y)+.1*wob));c=mix(c,vec3(1.),.85*smoothstep(.52,.72,fbm(p*vec3(3.,3.,5.)+wob*1.5+20.)));rim=.9;}
else if(uK<3.5){float f=fbm(p*3.5);c=mix(vec3(.46,.18,.09),vec3(.93,.52,.28),smoothstep(.25,.7,f));c=mix(c,vec3(.97,.93,.9),smoothstep(.93,.96,abs(y)+.04*wob));rim=.2;rc=vec3(1.,.6,.4);}
else if(uK<4.5){float b=sin(y*17.+wob*2.4)*.5+.5,f=fbm(vec3(p.xy*4.,y*26.));c=mix(vec3(.62,.38,.24),vec3(.98,.9,.77),smoothstep(.15,.8,b*.75+f*.4));vec2 s=vec2(atan(p.y,p.x)-.6,(y+.36)*2.1);float d=length(s*vec2(1.,1.25));c=mix(c,vec3(.8,.29,.15),.85*(1.-smoothstep(.17,.27,d)));c*=1.-.25*smoothstep(.7,1.,abs(y));}
else if(uK<5.5){float b=sin(y*21.+wob*.8)*.5+.5;c=mix(vec3(.78,.62,.38),vec3(1.,.9,.68),b*.6+wob*.35);c*=1.-.25*smoothstep(.75,1.,abs(y));}
else if(uK<6.5){c=mix(vec3(.5,.82,.86),vec3(.76,.95,.95),smoothstep(-.4,1.,y)+.1*wob);rim=.4;rc=vec3(.6,1.,1.);}
else if(uK<7.5){float f=fbm(vec3(p.xy*2.,y*9.));c=mix(vec3(.1,.2,.72),vec3(.36,.56,1.),f);c=mix(c,vec3(.95),.6*smoothstep(.68,.78,fbm(vec3(p.xy*3.,y*15.)+4.)));rim=.5;}
else{float f=fbm(p*4.);c=mix(vec3(.42,.27,.2),vec3(.87,.76,.66),smoothstep(.3,.65,f));c=mix(c,vec3(.98,.93,.86),1.-smoothstep(.5,.62,length(p-vec3(.8,.5,.1))));}
float l=dot(w,uSun),d=smoothstep(-.12,.95,l);c*=.05+1.2*d;c+=rc*rim*pow(1.-n.z,2.5)*smoothstep(-.3,.6,l);
float small=1.-smoothstep(6.,40.,px);c=mix(c,pow(c,vec3(.6))*.8+uC*.42,small*.85);
float a=smoothstep(1.,1.-2./px,r);gl_FragColor=vec4(c*a,a);}`],
    // Saturnringe mit dem Schatten des Planeten
    ring: [`attribute vec2 a;uniform vec3 uP,uU,uV2;uniform float uRad;varying vec2 q;varying vec3 wp;void main(){q=a;wp=(uU*a.x+uV2*a.y)*uRad;gl_Position=proj(cam(uP+wp));}`, NOISE+`uniform vec3 uSun;uniform float uBody;varying vec2 q;varying vec3 wp;void main(){float r=length(q);if(r>1.||r<.53)discard;float f=.55+.45*ns(vec3(r*46.,1.,1.));f*=smoothstep(.53,.6,r)*(1.-smoothstep(.97,1.,r));f*=1.-.9*smoothstep(.015,.0,abs(r-.86));f*=mix(.55,1.,smoothstep(.62,.68,r));
float t=dot(wp,uSun),d=length(wp-uSun*t);float sh=t<0.?smoothstep(uBody*.93,uBody*1.05,d):1.;vec3 c=mix(vec3(.72,.58,.4),vec3(1.,.92,.76),f)*(.12+.95*sh);float a=f*.9;gl_FragColor=vec4(c*a,a);}`],
};

// ---- Vektoren und Quaternionen [x, y, z, w] ----

const dir = (l, b) => [Math.cos(b * RAD) * Math.cos(l * RAD), Math.cos(b * RAD) * Math.sin(l * RAD), Math.sin(b * RAD)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, s) => a.map(v => v * s);
const add = (a, b, s = 1) => a.map((v, i) => v + b[i] * s);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scale(a, 1 / (Math.hypot(...a) || 1));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
/** "#rrggbb" (mit oder ohne Deckkraft) als drei Werte von 0 bis 1 */
export const toRgb = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255);

const multiply = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const rotation = (axis, angle) => [...scale(axis, Math.sin(angle / 2)), Math.cos(angle / 2)];
const slerp = (a, b, t) => {
    const d = a.reduce((sum, v, i) => sum + v * b[i], 0);
    const sign = d < 0 ? -1 : 1, angle = Math.acos(Math.min(1, Math.abs(d)));
    const [u, v] = angle > 1e-3 ? [Math.sin((1 - t) * angle), Math.sin(t * angle)] : [1 - t, t];
    return unit(a.map((x, i) => x * u + b[i] * v * sign));
};
const toRows = ([x, y, z, w]) => [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
];
const fromRows = m => {
    const trace = m[0][0] + m[1][1] + m[2][2];
    if (trace > 0) {
        const s = Math.sqrt(trace + 1) * 2;
        return [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4];
    }
    const i = [0, 1, 2].reduce((best, k) => m[k][k] > m[best][best] ? k : best, 0), j = (i + 1) % 3, k = (i + 2) % 3;
    const s = Math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]) * 2, q = [0, 0, 0, (m[k][j] - m[j][k]) / s];
    q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s;
    return q;
};
const transposed = m => [0, 1, 2].flatMap(c => m.map(row => row[c])); // Zeilen -> Spalten für WebGL

// Flugrichtung um die Milchstraße und deren Pol, in Koordinaten der Erdbahn
const APEX = dir(347, 59.6), GALACTIC_POLE = dir(180, 29.8);

/** Bahn eines Planeten: Achsen zum Perihel und 90° weiter, Stellung M heute, Umlauf und Schweif in Sekunden */
function orbitOf(p, days) {
    const N = p.N * RAD, w = (p.w - p.N) * RAD, i = p.i * RAD;
    const cN = Math.cos(N), sN = Math.sin(N), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
    const period = 10 * (p.T / 88) ** .33;
    return {
        ...p,
        X: [cN * cw - sN * sw * ci, sN * cw + cN * sw * ci, sw * si],
        Y: [-cN * sw - sN * cw * ci, -sN * sw + cN * cw * ci, cw * si],
        M: ((p.L - p.w + 360 * days / p.T) % 360) * RAD,
        period,
        tail: period * (.8 + 1.5 * Math.exp(-p.a / 1.8) + .25), // innere Planeten ziehen mehrere Windungen
        rgb: toRgb(p.color),
    };
}

function position(p) {
    const v = p.M + 2 * p.e * Math.sin(p.M) + 1.25 * p.e * p.e * Math.sin(2 * p.M);
    const r = p.a * (1 - p.e * p.e) / (1 + p.e * Math.cos(v));
    return add(scale(p.X, r * Math.cos(v)), p.Y, r * Math.sin(v));
}

function viewRotation({ v, roll }) {
    const f = unit(v), side = unit(add([0, 0, 1], APEX, -APEX[2])), third = cross(APEX, side);
    const up = unit(add([0, 1, 0], f, -f[1])), left = cross(f, up), c = Math.cos(roll * RAD), s = Math.sin(roll * RAD);
    const a = add(scale(up, c), left, s), b = cross(f, a);
    return fromRows([0, 1, 2].map(r => [0, 1, 2].map(k => f[r] * APEX[k] + a[r] * side[k] + b[r] * third[k])));
}

/** Blick auf einen Planeten, sodass ihn die Sonne schräg von der Seite beleuchtet */
function planetRotation(at) {
    const sun = unit(scale(at, -1));
    const z = unit(add(add(scale(sun, .62), cross([0, 0, 1], sun), .72), [0, 0, 1], .34)), x = unit(cross([0, 0, 1], z));
    return fromRows([x, cross(z, x), z]);
}

export class SolarScene {
    /** options: { view, tail, speed } als Schlüssel von VIEWS, TAILS und SPEEDS */
    constructor(canvas, options) {
        this.canvas = canvas;
        this.view = { ...VIEWS[options.view], q: viewRotation(VIEWS[options.view]) };
        this.tail = TAILS[options.tail];
        this.speed = SPEEDS[options.speed];
        this.palette = null; // Schweife in diesen Farben statt in denen der Planeten
        this.planets = PLANETS.map(p => orbitOf(p, Date.now() / 864e5 - 10957.5));
        this.time = 0;
        this.travelled = 0;
        this.pace = 1;               // beim Besuch eines Planeten läuft die Zeit langsamer
        this.from = this.target = -1; // Planet in der Bildmitte, -1 = ganzes System
        this.flight = 1;             // 0..1 auf dem Weg von `from` nach `target`
        this.turned = [0, 0, 0, 1];  // so weit hat der Finger gedreht
        this.zoom = 0;               // Logarithmus des Abstands
        this.spin = [0, 0];          // Schwung nach dem Loslassen, Pixel pro Sekunde
        this.held = false;
        this.home = true;            // gleitet in die Ausgangslage zurück (oder ist schon da)
        this.touchedAt = 0;
        this.gl = null;
        canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.gl = null; });
        canvas.addEventListener("webglcontextrestored", () => this.setup());
    }

    // ---- Bedienung ----

    /** Finger liegt auf (held) oder hat losgelassen: die Ansicht bleibt erst einmal stehen */
    touch(held) {
        this.held = held;
        this.home = false;
        this.touchedAt = performance.now();
        if (held) this.spin = [0, 0];
    }

    turnBy(dx, dy) {
        const way = Math.hypot(dx, dy);
        if (way) this.turned = unit(multiply(rotation([dy / way, dx / way, 0], way * 3.2 / (this.canvas.clientHeight || 1)), this.turned));
    }

    /** Faktor > 1 holt heran */
    zoomBy(factor) {
        const [near, far] = this.target < 0 ? [Math.log(1.6 / this.view.d), 1.05] : [-1, 3];
        this.zoom = Math.max(near, Math.min(far, this.zoom - Math.log(factor)));
    }

    /** Zu einem Planeten fliegen, -1 = zurück zum ganzen System */
    flyTo(index) {
        if (index === this.target) return;
        this.from = this.target;
        this.target = index;
        this.flight = 0;
        this.home = true;
        this.touchedAt = performance.now();
    }

    /** Planet an dieser Stelle (CSS-Pixel), sonst -1 */
    planetAt(x, y) {
        let best = -1, distance = 24;
        this.places().forEach((p, i) => {
            const d = Math.hypot(p.x - x, p.y - y) - p.radius;
            if (p.ahead && d < distance) { distance = d; best = i; }
        });
        return best;
    }

    /** Bewegt sich gerade mehr als der gemächliche Flug? Dann jedes Bild zeichnen */
    get busy() {
        return this.held || this.flight < 1 || Math.hypot(...this.spin) > 20
            || this.home && (Math.abs(this.zoom) > .003 || Math.abs(this.turned[3]) < .99999);
    }

    // ---- Ablauf ----

    /** dt in Sekunden; running = false hält das System an (weniger Bewegung), Drehen und Zoomen gehen weiter */
    step(dt, running = true) {
        this.pace += ((this.target < 0 ? 1 : .2) - this.pace) * Math.min(1, dt * 1.5);
        if (running) {
            const passed = dt * this.pace;
            this.time += passed;
            this.travelled = (this.travelled + passed * this.speed) % BOX;
            for (const p of this.planets) p.M = (p.M + TAU * passed / p.period) % TAU;
        }
        this.flight = Math.min(1, this.flight + dt / FLIGHT_S);
        if (!this.held && Math.hypot(...this.spin) > 5) {
            this.turnBy(this.spin[0] * dt, this.spin[1] * dt);
            this.spin = scale(this.spin, Math.exp(-dt * 3.5));
        }
        const idle = this.held ? 0 : performance.now() - this.touchedAt;
        if (this.target >= 0 && idle > PLANET_HOME_AFTER_MS) this.flyTo(-1);
        else if (this.target < 0 && idle > HOME_AFTER_MS) this.home = true;
        if (this.home) {
            const k = 1 - Math.exp(-dt * 2.2);
            this.turned = slerp(this.turned, [0, 0, 0, 1], k);
            this.zoom *= 1 - k;
        }
    }

    // ---- Kamera ----

    #cameraFor(index) {
        if (index < 0) return { ...this.view, t: [0, 0, 0] };
        const p = this.planets[index], t = position(p);
        return { q: planetRotation(t), t, d: p.r * (index === SATURN ? 13 : 9), o: [0, .03] };
    }

    #aim(width, height) {
        const a = this.#cameraFor(this.from), b = this.#cameraFor(this.target), k = ease(this.flight), aspect = width / height;
        // Ganz leichtes Schwanken, damit auch die Ausgangslage lebt
        const sway = rotation([0, 1, 0], this.target < 0 ? .07 * Math.sin(this.time * .045) : 0);
        const rows = toRows(multiply(multiply(sway, this.turned), slerp(a.q, b.q, k)));
        let distance = Math.exp(mix(Math.log(a.d), Math.log(b.d), k) + this.zoom) * Math.min(2.2, Math.max(1, 1.9 / aspect));
        if (this.flight < 1 && this.from >= 0 && this.target >= 0) distance += Math.sin(Math.PI * k) * 2.5;
        const centred = Math.exp(-Math.abs(this.zoom) * .7);
        this.camera = {
            rows, distance, target: a.t.map((v, i) => mix(v, b.t[i], k)),
            focal: [2.6 / aspect, 2.6], offset: a.o.map((v, i) => mix(v, b.o[i], k) * centred), k,
        };
    }

    /** Wo die Planeten gerade zu sehen sind, in CSS-Pixeln */
    places() {
        const c = this.camera, w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        if (!c) return [];
        return this.planets.map(p => {
            const r = add(position(p), c.target, -1), depth = c.distance - dot(c.rows[2], r);
            return {
                x: (c.focal[0] * dot(c.rows[0], r) / depth + c.offset[0] + 1) / 2 * w,
                y: (1 - c.focal[1] * dot(c.rows[1], r) / depth - c.offset[1]) / 2 * h,
                radius: p.r * c.focal[1] / Math.max(depth, .01) * h / 2, ahead: depth > .1,
            };
        });
    }

    // ---- WebGL ----

    /** false, wenn es kein WebGL gibt */
    setup() {
        const gl = this.canvas.getContext("webgl", { alpha: false, antialias: true });
        if (!gl || gl.isContextLost()) return false;
        this.programs = Object.fromEntries(Object.entries(PROGRAMS).map(([name, source]) => [name, SolarScene.#compile(gl, ...source)]));
        this.#buildGeometry(gl);
        this.gl = gl;
        return true;
    }

    static #compile(gl, vertex, fragment) {
        const program = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, HEAD + vertex], [gl.FRAGMENT_SHADER, "precision highp float;" + fragment]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
            gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
        const uniforms = {}, attributes = {};
        for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0; i--;) {
            const { name } = gl.getActiveUniform(program, i);
            uniforms[name] = gl.getUniformLocation(program, name);
        }
        for (let i = gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) || 0; i--;) {
            const { name } = gl.getActiveAttrib(program, i);
            attributes[name] = gl.getAttribLocation(program, name);
        }
        return { program, uniforms, attributes };
    }

    #buildGeometry(gl) {
        // Fester Startwert: jedes Mal derselbe Sternenhimmel
        let seed = 7;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const gauss = () => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(TAU * random());
        /** layout: [Name, Anzahl Werte] je Attribut */
        const buffer = (data, layout) => {
            const id = gl.createBuffer(), size = layout.reduce((sum, [, n]) => sum + n, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, id);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
            return { id, layout, size, count: data.length / size };
        };

        const strip = [];
        for (let i = 0; i <= 700; i++) strip.push(i / 700, -1, i / 700, 1);

        const near = [];
        for (let i = 0; i < 1100; i++) {
            const p = [random() * BOX, random() * BOX, random() * BOX], light = .1 + .75 * random() ** 3;
            for (const [end, side] of [[-1, -1], [1, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) near.push(...p, end, side, light);
        }

        const far = [], across = unit(cross(GALACTIC_POLE, APEX));
        for (let i = 0; i < 9000; i++) { // Milchstraße
            const l = random() * TAU, band = add(scale(APEX, Math.cos(l)), across, Math.sin(l));
            const light = (.07 + .2 * random()) * (.65 + .35 * Math.cos(l + Math.PI / 2));
            far.push(...unit(add(band, GALACTIC_POLE, gauss() * .13)), light, light * .95, light * .95, 1.1 + .5 * random());
        }
        for (let i = 0; i < 1500; i++) {
            const m = random() ** 4, light = .25 + .75 * m, tint = random();
            far.push(...unit([gauss(), gauss(), gauss()]), light * (tint < .3 ? 1 : .85), light * .9, light * (tint < .3 ? .78 : 1), 1.2 + 1.7 * m);
        }

        this.buffers = {
            strip: buffer(strip, [["a", 2]]),
            quad: buffer([-1, -1, 1, -1, -1, 1, 1, 1], [["a", 2]]),
            near: buffer(near, [["p", 3], ["a", 3]]),
            far: buffer(far, [["p", 3], ["a", 4]]),
        };
    }

    /** Programm und Punkte wählen, Kamera setzen; liefert eine Funktion zum Setzen der Werte */
    #use(name, bufferName) {
        const gl = this.gl, { program, uniforms, attributes } = this.programs[name], b = this.buffers[bufferName], c = this.camera;
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.id);
        for (let i = 0; i < 2; i++) gl.disableVertexAttribArray(i);
        let offset = 0;
        for (const [attribute, n] of b.layout) {
            const at = attributes[attribute];
            if (at !== undefined) {
                gl.enableVertexAttribArray(at);
                gl.vertexAttribPointer(at, n, gl.FLOAT, false, b.size * 4, offset * 4);
            }
            offset += n;
        }
        const set = values => {
            for (const [key, v] of Object.entries(values)) {
                const at = uniforms[key];
                if (at === undefined) continue;
                if (typeof v === "number") gl.uniform1f(at, v);
                else if (v.length === 2) gl.uniform2fv(at, v);
                else if (v.length === 3) gl.uniform3fv(at, v);
                else gl.uniformMatrix3fv(at, false, v);
            }
        };
        set({ uR: transposed(c.rows), uT: c.target, uD: c.distance, uF: c.focal, uO: c.offset, uS: [this.canvas.width, this.canvas.height] });
        return set;
    }

    draw() {
        const gl = this.gl, canvas = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
        if (!gl || !w || !h) return;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        this.#aim(w, h);
        const px = h / 400, toWorld = this.camera.rows.flat(), k = this.camera.k;
        const at = this.planets.map(position), sunward = at.map(p => unit(scale(p, -1)));
        const colors = this.planets.map((p, i) => this.palette ? this.palette[i % this.palette.length] : p.rgb);
        const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.viewport(0, 0, w, h);
        gl.depthMask(true);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.disable(gl.DEPTH_TEST);
        this.#use("far", "far");
        gl.drawArrays(gl.POINTS, 0, this.buffers.far.count);

        // Schein der Sonne, beim Planeten schwächer, damit das All schwarz bleibt
        const wide = mix(this.from < 0 ? 1 : .12, this.target < 0 ? 1 : .12, k);
        let set = this.#use("glow", "quad");
        set({ uP: [0, 0, 0], uMinPx: 0, uRad: SUN_RADIUS * 12, uK: 8, uC: scale([.6, .29, .09], wide) });
        quad();
        set({ uRad: SUN_RADIUS * 3.6, uK: 5, uC: [1.7, .98, .4] });
        quad();

        // Kugeln, mit Tiefe
        gl.enable(gl.DEPTH_TEST);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        set = this.#use("sun", "quad");
        set({ uP: [0, 0, 0], uRad: SUN_RADIUS, uMinPx: 2, uI: toWorld, uTime: this.time % 2000 });
        quad();
        set = this.#use("ball", "quad");
        set({ uI: toWorld, uMinPx: 1.9 * px });
        this.planets.forEach((p, i) => {
            const pole = [Math.sin(p.tilt * RAD), 0, Math.cos(p.tilt * RAD)], angle = this.time * (i < 4 ? .12 : .2) + i;
            const x = add(scale([pole[2], 0, -pole[0]], Math.cos(angle)), [0, 1, 0], Math.sin(angle));
            set({ uP: at[i], uRad: p.r, uK: i, uC: p.rgb, uSun: sunward[i], uAx: transposed([x, cross(pole, x), pole]) });
            quad();
        });

        // Ab hier verdeckt nichts mehr etwas anderes
        gl.depthMask(false);
        const saturn = this.planets[SATURN], tilt = saturn.tilt * RAD;
        set = this.#use("ring", "quad");
        set({
            uP: at[SATURN], uU: [Math.cos(tilt), 0, -Math.sin(tilt)], uV2: [0, 1, 0],
            uRad: saturn.r * 2.3, uBody: saturn.r, uSun: sunward[SATURN],
        });
        quad();
        gl.blendFunc(gl.ONE, gl.ONE);
        set = this.#use("dust", "near");
        set({ uV: APEX, uGo: this.travelled, uLen: this.speed * .55 });
        gl.drawArrays(gl.TRIANGLES, 0, this.buffers.near.count);

        set = this.#use("trail", "strip");
        const strength = mix(this.from < 0 ? 1 : .55, this.target < 0 ? 1 : .55, k);
        /** Breiter Schein und schmaler heller Kern */
        const trail = (values, seconds, width, minPx, light) => {
            set({ ...values, uL: scale(APEX, this.speed * seconds) });
            for (const [f, m, l] of [[3.4, 5, .2], [.6, 1.5, 1]]) {
                set({ uW: width * f, uMin: minPx * m * px, uA: light * l * strength });
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.buffers.strip.count);
            }
        };
        trail({ uE: [0, 0, 0], uX: [1, 0, 0], uY: [0, 1, 0], uTurn: 0, uR0: SUN_RADIUS, uC: [1, .62, .24] }, 60 * this.tail, .2, 1.8, .7);
        this.planets.forEach((p, i) => {
            const seconds = p.tail * this.tail;
            trail({ uE: [p.a, p.e, p.M], uX: p.X, uY: p.Y, uTurn: TAU * seconds / p.period, uR0: p.r, uC: colors[i] },
                seconds, Math.min(p.r * .5, .085), 1.35, 1.1);
        });

        set = this.#use("glow", "quad");
        set({ uK: 5, uMinPx: 7 * px });
        this.planets.forEach((p, i) => { set({ uP: at[i], uRad: p.r * 2.1, uC: scale(p.rgb, .35) }); quad(); });
    }
}
