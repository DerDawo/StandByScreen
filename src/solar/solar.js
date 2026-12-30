/**
 * Sonnensystem für den Uhr-Stil „Orbit“: Die Sonne fliegt durchs Weltall und nimmt neun Planeten mit
 * (samt Pluto). Jeder zieht einen Schweif hinter sich her, der sich zu einer Spirale windet, weil jeder
 * Punkt des Schweifs im All stehen bleibt, während das System weiterfliegt.
 *
 * Echt sind die Stellung der Planeten beim Öffnen, Neigung und Form der Bahnen (nur Merkur und Pluto sind
 * etwas runder) und die Flugrichtung um die Milchstraße, rund 60° zur Bahnebene. Abstände, Größen und
 * Umlaufzeiten sind gestaucht, sonst wäre nichts zu sehen. Mit dem Tempo „realistic“ laufen Umlauf und Eigendrehung
 * in Echtzeit, dann sind nur noch Abstände, Größen und die vorbeiziehenden Sterne gestaucht. Gezeichnet wird mit WebGL 2, die Oberflächen sind
 * echte Karten (Quellen und Lizenzen: tools/planet-textures.py), Wolken der Venus und Plasma der Sonne sind berechnet.
 */

/* map Bild der Oberfläche; air Atmosphäre: Farbe, Höhe in Planetenradien, Stärke (ohne: keine Luft, harter Schatten);
   relief: wie stark helle und dunkle Stellen als Gelände wirken.
   T Umlauf in Tagen, L mittlere Länge J2000, w Perihel, N Knoten, i Neigung (Grad), e Exzentrizität,
   a Bahnradius und r Größe auf dem Bildschirm (gestaucht).
   Für „realistic“ und das Infofeld: E echte Exzentrizität, wo e abweicht; axis echte Drehung nach IAU (WGCCRE 2015): Rektaszension und
   Deklination des Nordpols, Stand des Nullmeridians J2000 und Drehung pro Tag (Grad). Jupiter richtet
   sich nach dem Großen Roten Fleck (bei -48° auf der Karte): System II (43.3 + 870.27 pro Tag), der Fleck darin bei
   91° am 1. Juni 2026 und 1.75° pro Monat nach Westen (Sky & Telescope, JUPOS). Die Drift schwankt, darum
   alle paar Jahre nachmessen: Stand = 43.3 - Länge + 48 + Drift pro Tag * Tage seit J2000. */
export const PLANETS = [
    { id: "mercury", tilt: 0.03, a: .8, r: .07, T: 87.969, L: 252.25, w: 77.46, N: 48.33, i: 7, e: .2, color: "#c9bcae", year: [88, "day"],
        map: "mercury", E: .2056, axis: [281.01, 61.415, 329.5988, 6.1385108], relief: 0.9 },
    { id: "venus", tilt: 177, a: 1.12, r: .11, T: 224.701, L: 181.98, w: 131.53, N: 76.68, i: 3.39, e: .007, color: "#f5cf86", year: [225, "day"],
        map: "venus", axis: [272.76, 67.16, 160.2, -1.4813688], relief: 0, air: { color: [1., .84, .52], height: .05, strength: .95 } },
    { id: "earth", tilt: 23.4, a: 1.48, r: .115, T: 365.256, L: 100.47, w: 102.95, N: 0, i: 0, e: .017, color: "#4fa3ff", year: [1, "year"],
        map: "../earth/day", axis: [0, 90, 190.147, 360.9856235], relief: 0, air: { color: [.30, .60, 1.], height: .035, strength: 1.15 } },
    { id: "mars", tilt: 25, a: 1.86, r: .085, T: 686.98, L: 355.43, w: 336.04, N: 49.58, i: 1.85, e: .093, color: "#ff6a3c", year: [1.9, "year"],
        map: "mars", axis: [317.681, 52.887, 176.63, 350.89198226], relief: 0.5, air: { color: [1., .62, .42], height: .022, strength: .5 } },
    { id: "jupiter", tilt: 3, a: 2.7, r: .3, T: 4332.59, L: 34.4, w: 14.75, N: 100.56, i: 1.3, e: .048, color: "#eab083", year: [12, "year"],
        map: "jupiter", axis: [268.057, 64.495, 194.98, 870.212505], relief: 0, air: { color: [1., .84, .68], height: .016, strength: .45 } },
    { id: "saturn", tilt: 26.7, a: 3.6, r: .24, T: 10759.2, L: 49.94, w: 92.43, N: 113.72, i: 2.49, e: .056, color: "#f3da9b", year: [29, "year"],
        map: "saturn", axis: [40.589, 83.537, 38.9, 810.7939024], relief: 0, air: { color: [1., .88, .62], height: .018, strength: .45 } },
    { id: "uranus", tilt: 98, a: 4.5, r: .17, T: 30688.5, L: 313.23, w: 170.96, N: 74.23, i: .77, e: .047, color: "#84ecec", year: [84, "year"],
        map: "uranus", axis: [257.311, -15.175, 203.81, -501.1600928], relief: 0, air: { color: [.62, .96, 1.], height: .03, strength: .7 } },
    { id: "neptune", tilt: 28, a: 5.35, r: .165, T: 60182, L: 304.88, w: 44.97, N: 131.72, i: 1.77, e: .009, color: "#4d70ff", year: [165, "year"],
        map: "neptune", axis: [299.36, 43.46, 249.978, 541.1397757], relief: 0, air: { color: [.32, .52, 1.], height: .03, strength: .85 } },
    { id: "pluto", tilt: 120, a: 6.0, r: .06, T: 90560, L: 238.93, w: 224.07, N: 110.3, i: 17.16, e: .2, color: "#e6a9c9", year: [248, "year"],
        map: "pluto", E: .2488, axis: [132.993, -6.163, 302.695, 56.3625225], relief: 0.5, air: { color: [.45, .62, 1.], height: .03, strength: .35 } },
];
const SATURN = 5, SUN_RADIUS = .42;
const RING = [1.241, 2.274]; // innerer und äußerer Rand der Ringe in Saturnradien, wie in ring.webp

/** Blickwinkel. v: Flugrichtung im Bild (rechts, oben, zum Betrachter), roll: Drehung um sie, d: Abstand, o: Versatz */
export const VIEWS = {
    tilted: { v: [-.8, .3, .5], roll: 240, d: 19.5, o: [-.07, .02] },
    side: { v: [-1, .14, .16], roll: 245, d: 21, o: [-.22, .02] },
    front: { v: [-.12, .2, .97], roll: 200, d: 17, o: [.02, -.04] },
    behind: { v: [-.72, .3, -.6], roll: 240, d: 22, o: [-.12, .02] },
};
/** Was in der Mitte steht, in der Reihenfolge der Planeten; "system" ist alles rund um die Sonne */
export const FOCUS = ["system", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];
/** Schweiflänge und Fluggeschwindigkeit (Einheiten der Szene pro Sekunde) */
export const TAILS = { none: 0, short: .3, medium: .6, long: 1.1 };
export const SPEEDS = { slow: .15, medium: .3, fast: .6, realistic: .6 };

/** So schnell umrundet die Sonne samt Planeten die Milchstraße, in km/h (NASA) */
const GALACTIC_KMH = 828000;
const AU_KM = 149597870.7;

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const HOME_AFTER_MS = 7000, PLANET_HOME_AFTER_MS = 14000;
const SAMPLERS = ["uMap", "uClouds", "uLights", "uRings"];
const NO_AIR = { color: [0, 0, 0], height: 0, strength: 0 };
const BOX = 46; // Kantenlänge des Würfels, in dem sich die nahen Sterne wiederholen

// ---- Shader ----

const VERTEX_START = `#version 300 es
precision highp float;
#define attribute in
#define varying out
`;
const FRAGMENT_START = `#version 300 es
precision highp float;
#define varying in
#define gl_FragColor color
out vec4 color;
`;
const HEAD = `uniform mat3 uR;uniform vec3 uT;uniform float uD;uniform vec2 uF,uO,uS;
vec3 cam(vec3 p){vec3 c=uR*(p-uT);c.z-=uD;return c;}
vec4 proj(vec3 c){float w=-c.z;return vec4(uF*c.xy+uO*w,(-1.0002)*c.z-.02,w);}`;
/** Rauschen und Helfer für Kugelkarten, auch für portrait.js */
export const NOISE = `float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){x+=vec3(11.3,47.7,83.1);vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
float soft(vec3 p){return .54*ns(p)+.27*ns(p*2.03+7.1)+.135*ns(p*4.12+21.5);}
float dither(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
// Ort auf der Karte und passende Bildstufe. Selbst gewählt, sonst entsteht eine Naht, wo die Karte zusammenstößt
vec2 sphere(vec3 p){return vec2(atan(p.y,p.x)/6.2831853+.5,.5-asin(clamp(p.z,-1.,1.))/3.1415927);}
float lodOf(float width,float px,float z){return max(log2(width/(6.2831853*px*sqrt(max(z,.04))))-.35,0.);}`;
/** Mitte einer Fläche zum Betrachter hin; q von -1 bis 1, px = halbe Kantenlänge in Pixeln */
const BB = `attribute vec2 a;uniform vec3 uP;uniform float uRad,uMinPx;varying vec2 q;varying float px;
void main(){vec3 c=cam(uP);float r=max(uRad,uMinPx*-c.z/(uF.y*uS.y*.5));px=r*uF.y/max(-c.z,.01)*uS.y*.5;q=a;c.xy+=a*r;gl_Position=proj(c);}`;
const PROGRAMS = {
    // Schweif: Band entlang der zurückliegenden Bahn. Jeder Punkt bleibt im All stehen, das System fliegt weiter
    trail: [`attribute vec2 a;uniform vec3 uE,uL,uX,uY;uniform float uTurn,uW,uMin,uR0;varying float q,s,k;
vec3 at(float t){float m=uE.z-uTurn*t,v=m+(2.-.25*uE.y*uE.y)*uE.y*sin(m)+1.25*uE.y*uE.y*sin(2.*m)+1.0833*uE.y*uE.y*uE.y*sin(3.*m),r=uE.x*(1.-uE.y*uE.y)/(1.+uE.y*cos(v));return r*(cos(v)*uX+sin(v)*uY)-uL*t;}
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
    // Farbiger Schimmer um weit entfernte Planeten
    glow: [BB, `uniform vec3 uC;uniform float uK;varying vec2 q;void main(){float r=length(q);if(r>1.)discard;float f=(exp(-r*uK)-exp(-uK))*(1.-r);gl_FragColor=vec4(uC*f,1.);}`],
    // Schein der Sonne (q in Sonnenradien). Aus der Ferne (uNear 0) wie im Uhr-Stil „Erde“, aus der Nähe eine
    // Korona mit Strahlen und Protuberanzen am Rand
    sunGlow: [BB, NOISE + `
        uniform float uNear, uTime, uLight, uSize;
        varying vec2 q;
        varying float px;
        void main() {
            vec2 p = q * uSize;
            float r = length(p), h = max(r - 1., 0.);
            if (r < 1. - 4. * uSize / px || r > uSize) discard; // dahinter liegt die Sonne selbst
            float edge = 1. - smoothstep(.55, 1., length(q));
            vec3 far = vec3(1., .86, .62) * .85 * exp(-h * 1.1) + vec3(1., .66, .36) * .24 * exp(-r * .30);
            vec3 c = far * (1. - uNear) * uLight;
            if (uNear > 0.) {
                // Auf dem Kreis statt über den Winkel gerechnet, so gibt es keine Naht
                vec2 d = p / max(r, 1e-3);
                float rays = fbm(vec3(d * 2.6, r * .55 - uTime * .05)), fine = fbm(vec3(d * 9., r * 1.1 - uTime * .09));
                float corona = exp(-h * 2.1) * (.30 + 1.1 * rays * rays + .5 * rays * fine) + .55 * exp(-h * 9.);
                float swell = soft(vec3(d * 3.4, uTime * .025 + 4.));
                float height = .012 + .30 * pow(smoothstep(.50, .82, swell), 1.6);
                float flame = fbm(vec3(p * 7. - d * uTime * .12, uTime * .06));
                float arc = exp(-h / height * 1.5) * smoothstep(.30, .68, flame) * smoothstep(0., .012, h);
                c += (mix(vec3(1., .30, .05), vec3(1., .74, .38), exp(-h * 4.)) * corona * .85 + vec3(1., .34, .08) * arc * 1.5) * uNear;
            }
            gl_FragColor = vec4(c * edge + (dither() - .5) / 255., 1.);
        }`],
    // Sonne: aus der Ferne eine gleißend helle Scheibe, aus der Nähe brodelndes Plasma
    sun: [BB, NOISE + `
        uniform mat3 uI;
        uniform float uTime, uNear;
        uniform sampler2D uMap;
        varying vec2 q;
        varying float px;
        void main() {
            float r = length(q);
            if (r > 1.) discard;
            vec3 c = vec3(1., .97, .90);
            if (uNear > 0.) {
                float z = sqrt(1. - r * r);
                vec3 n = uI * vec3(q, z);
                // Strömung: das Rauschen verschiebt sich selbst, dadurch wirkt es zäh und wirbelt
                float t = uTime * .035;
                vec3 flow = vec3(soft(n * 2.4 + t), soft(n * 2.4 + 17. - t), soft(n * 2.4 + 31. + t * .7)) - .47;
                vec3 p = normalize(n + flow * .16);
                float map = dot(textureLod(uMap, sphere(p), lodOf(1024., px, z)).rgb, vec3(.45, .45, .10));
                float cells = fbm(p * 26. + flow * 5. + vec3(0., 0., t * 5.));
                float big = fbm(p * 5. + flow * 3. - t * 2.);
                float veins = 1. - abs(2. * fbm(p * 11. + flow * 6. + t * 3.) - .94) * 2.6;
                float heat = map * .62 + (cells - .47) * .75 + (big - .47) * .85 + smoothstep(.45, 1., veins) * .16 + .10;
                heat = heat * (.62 + .38 * z) + .10 * z;
                vec3 fire = mix(vec3(.30, .025, .0), vec3(.93, .20, .015), smoothstep(.02, .34, heat));
                fire = mix(fire, vec3(1., .56, .10), smoothstep(.26, .56, heat));
                fire = mix(fire, vec3(1., .88, .50), smoothstep(.50, .80, heat));
                fire = mix(fire, vec3(1., .98, .88), smoothstep(.76, 1.08, heat));
                // Am Rand schaut man flach durch die heiße Hülle
                fire += vec3(1., .36, .07) * pow(1. - z, 3.) * .75;
                c = mix(c, fire, uNear);
            }
            float a = smoothstep(1., 1. - 2. / px, r);
            gl_FragColor = vec4(c * a, a);
        }`],
    // Planetenkugel mit Karte, uKind = Nummer in PLANETS
    ball: [BB, NOISE + `
        uniform mat3 uI, uAx;       // Bild -> Szene, Szene -> Planet (z zum Nordpol)
        uniform vec3 uSun, uC, uAir;
        uniform float uKind, /* 1 Venus, 2 Erde, 3 Mars, 5 Saturn */  uWidth, uRelief, uSoft, uAirLight, uTime;
        uniform vec2 uRing;
        uniform sampler2D uMap, uClouds, uLights, uRings;
        varying vec2 q;
        varying float px;
        vec3 linear(vec3 c) { return pow(c, vec3(2.1)); }
        void main() {
            float r = length(q);
            if (r > 1.) discard;
            vec3 n = vec3(q, sqrt(1. - r * r)), w = uI * n, p = uAx * w, sun = uAx * uSun;
            vec2 uv = sphere(p);
            float lod = lodOf(uWidth, px, n.z), s = dot(p, sun), warmth = 0.;
            vec3 ground = linear(textureLod(uMap, uv, lod).rgb), bump = p, extra = vec3(0.);

            if (uRelief > 0.) {
                // Kein Höhenmodell: helle Kraterränder und dunkle Senken als Gelände gelesen
                vec2 e = vec2(1., 2.) / uWidth * exp2(lod);
                vec3 g = vec3(.33);
                float dx = dot(textureLod(uMap, uv + vec2(e.x, 0.), lod).rgb - textureLod(uMap, uv - vec2(e.x, 0.), lod).rgb, g);
                float dy = dot(textureLod(uMap, uv - vec2(0., e.y), lod).rgb - textureLod(uMap, uv + vec2(0., e.y), lod).rgb, g);
                vec3 east = normalize(vec3(-p.y, p.x, 1e-4));
                bump = normalize(p - uRelief * exp2(-lod * .5) * (dx * east + dy * cross(p, east)));
            }
            if (uKind == 1.) {
                // Venus: unter der dichten Wolkendecke schimmert die Oberfläche nur durch
                vec3 v = vec3(p.xy, p.z * 2.6 + .9 * abs(p.z));
                vec3 swirl = vec3(soft(v * 1.6 + uTime * .006), soft(v * 1.6 + 9.), 0.);
                float veil = fbm(v * vec3(1.2, 1.2, 2.2) + swirl * 1.5);
                vec3 cream = mix(vec3(.72, .47, .22), vec3(.98, .82, .55), smoothstep(.22, .74, veil));
                ground = mix(ground * 1.25, cream, .80 + .14 * smoothstep(.35, .65, veil));
            }
            // Mars: die Karte ist kräftiger gefärbt als der Planet
            if (uKind == 3.) ground = mix(vec3(dot(ground, vec3(.33))), ground, .74) * vec3(1.2, 1.16, .98);
            float light = smoothstep(-uSoft, uSoft + .10, s) * max(mix(dot(bump, sun), 1., uSoft * .5), 0.) * 1.45;
            if (uKind == 2.) {
                vec2 cuv = uv - vec2(uTime * .0006, 0.);
                float cloud = textureLod(uClouds, cuv, lod).r, shadow = textureLod(uClouds, cuv - vec2(.0015), max(lod, 1.)).r;
                float water = smoothstep(0., .10, ground.b - ground.r * 1.15);
                float glint = pow(max(dot(reflect(-uSun, w), uI[2]), 0.), 30.) * water * (1. - cloud);
                ground = mix(ground * 1.7 * (1. - .45 * shadow), vec3(.92, .95, 1.), cloud * .88);
                float city = textureLod(uLights, uv, lod).r + .7 * textureLod(uLights, uv, lod + 2.5).r;
                extra = vec3(.42, .36, .26) * glint * light
                    + vec3(1., .68, .34) * city * (1. - smoothstep(-.16, .04, s)) * (1. - .65 * cloud) * smoothstep(8., 30., px);
            }
            if (uKind == 5.) {
                // Schatten der Ringe auf der Kugel
                float t = -p.z / (abs(sun.z) < 1e-3 ? 1e-3 : sun.z);
                float at = (length(p + sun * t) - uRing.x) / (uRing.y - uRing.x);
                if (t > 0. && at > 0. && at < 1.) light *= 1. - .80 * textureLod(uRings, vec2(at, .5), 4.).a;
            }
            // Dämmerung färbt sich in der Luft warm
            vec3 dusk = mix(vec3(1.), vec3(1.22, .80, .58), uAirLight * .7 * exp(-pow((s - .05) / .13, 2.)));
            // Nachtseite: Sternenlicht, gerade so viel, dass man Oberfläche und Rundung erkennt
            vec3 night = vec3(.055, .064, .085) * (.55 + .45 * n.z);
            vec3 c = ground * (light * dusk + night * (1. - .8 * clamp(light, 0., 1.))) * mix(.62, 1., sqrt(n.z)) + extra;
            // Dunst zum Rand hin, auch nachts ein Hauch
            float haze = pow(1. - n.z, 2.8) * uAirLight;
            c = mix(c, uAir * (.05 + .95 * smoothstep(-.25, .5, s)), min(haze * .85, .9));
            c = pow(clamp(c, 0., 1.), vec3(1. / 2.1));
            // Weit weg nur ein Punkt: dort zählt die Farbe, nicht der Schatten
            float dot_ = 1. - smoothstep(6., 40., px);
            c = mix(c, c * .75 + uC * .40, dot_ * .85) + (dither() - .5) / 255.;
            float a = smoothstep(1., 1. - 2. / px, r);
            gl_FragColor = vec4(c * a, a);
        }`],
    // Atmosphäre außerhalb der Kugel (q bis uSize Planetenradien): heller Saum, nach außen auslaufend
    air: [BB, NOISE + `
        uniform mat3 uI;
        uniform vec3 uSun, uAir;
        uniform float uSize, uHeight, uAirLight;
        varying vec2 q;
        varying float px;
        void main() {
            vec2 p = q * uSize;
            float r = length(p), one = px / uSize; // Planetenradius in Pixeln
            if (r > uSize) discard;
            float h = max(r - 1., 0.), s = dot(uI * vec3(p / max(r, 1e-3), 0.), uSun);
            float lit = smoothstep(-.45, .55, s);
            float f = .62 * exp(-h / uHeight * 1.6) + .30 * exp(-h / uHeight * .5);
            f *= smoothstep(1. - 2. / one, 1., r) * (1. - smoothstep(uSize * .8, uSize, r)) * smoothstep(5., 30., one);
            vec3 c = mix(uAir, uAir * vec3(1.25, .75, .55), .5 * exp(-pow((s + .05) / .16, 2.)));
            gl_FragColor = vec4(c * f * uAirLight * (.10 + .95 * lit) + (dither() - .5) / 255. * step(.004, f), 1.);
        }`],
    // Saturnringe mit dem Schatten des Planeten; uRing innerer und äußerer Rand in Saturnradien
    ring: [`
        attribute vec2 a;
        uniform vec3 uP, uU, uV2;
        uniform float uRad;
        uniform vec2 uRing;
        varying vec3 at;
        varying vec2 q;
        void main() { q = a * uRing.y * 1.01; at = uU * q.x + uV2 * q.y; gl_Position = proj(cam(uP + at * uRad)); }`, `
        uniform vec3 uSun, uPole, uEye;
        uniform float uHalf; // 1 vordere, -1 hintere Hälfte
        uniform vec2 uRing;
        uniform sampler2D uRings;
        varying vec3 at;
        varying vec2 q;
        void main() {
            if (dot(at, uEye) * uHalf < 0.) discard;
            float r = length(q), x = (r - uRing.x) / (uRing.y - uRing.x), e = fwidth(x);
            vec4 t = texture(uRings, vec2(x, .5));
            t.a *= smoothstep(-e, e, x) * (1. - smoothstep(1. - e, 1. + e, x));
            if (t.a < .004) discard;
            float along = dot(at, uSun), d = length(at - uSun * along);
            float lit = along < 0. ? smoothstep(.965, 1.025, d) : 1.;
            // Von der unbeleuchteten Seite scheint das Licht nur durch die dünnen Stellen
            float side = dot(uSun, uPole) * dot(uEye, uPole);
            float through = mix(.30 + .25 * (1. - t.a), 1., smoothstep(-.02, .02, side));
            vec3 c = t.rgb * vec3(1., .95, .86) * (.09 + .95 * lit * through);
            float a = min(t.a * 1.12, 1.);
            gl_FragColor = vec4(c * a, a);
        }`],
};

// ---- Vektoren und Quaternionen [x, y, z, w] ----

const dir = (l, b) => [Math.cos(b * RAD) * Math.cos(l * RAD), Math.cos(b * RAD) * Math.sin(l * RAD), Math.sin(b * RAD)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, s) => a.map(v => v * s);
const add = (a, b, s = 1) => a.map((v, i) => v + b[i] * s);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scale(a, 1 / (Math.hypot(...a) || 1));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Fährt ganz sanft an und kommt ganz sanft zum Stehen (auch die Beschleunigung beginnt und endet bei 0) */
const ease = t => t * t * t * (t * (6 * t - 15) + 10);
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
const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
/** Drehung als Achse mal Winkel und zurück */
const toTurn = q => { const s = Math.hypot(q[0], q[1], q[2]); return s < 1e-9 ? [0, 0, 0] : scale(q.slice(0, 3), 2 * Math.atan2(s, Math.abs(q[3])) / s * (q[3] < 0 ? -1 : 1)); };
const fromTurn = v => rotation(unit(v), Math.hypot(...v));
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
        M: meanAnomaly(p, days),
        period,
        tail: period * (.8 + 1.5 * Math.exp(-p.a / 1.8) + .25), // innere Planeten ziehen mehrere Windungen
        rgb: toRgb(p.color),
    };
}

/** Winkel seit dem Perihel, dieselbe Reihe wie im Schweif */
function anomaly({ e, M }) {
    return M + (2 - e * e / 4) * e * Math.sin(M) + 1.25 * e * e * Math.sin(2 * M) + 13 / 12 * e ** 3 * Math.sin(3 * M);
}

/** Mittlere Anomalie; days = Tage seit J2000 */
const meanAnomaly = (p, days) => ((p.L - p.w + 360 * days / p.T) % 360) * RAD;
const daysNow = () => Date.now() / 864e5 - 10957.5;

function position(p) {
    const v = anomaly(p);
    const r = p.a * (1 - p.e * p.e) / (1 + p.e * Math.cos(v));
    return add(scale(p.X, r * Math.cos(v)), p.Y, r * Math.sin(v));
}

/** Echte Lage eines Planeten im All: Richtung zum Nordpol und zum Nullmeridian (Mitte der Karte) auf dem Äquator */
export function bodyAxes({ axis: [ra, dec, start, perDay] }, days) {
    // vom Himmelsäquator in die Ebene der Erdbahn
    const c = Math.cos(23.4393 * RAD), s = Math.sin(23.4393 * RAD), ecliptic = ([x, y, z]) => [x, c * y + s * z, c * z - s * y];
    const pole = ecliptic(dir(ra, dec)), node = ecliptic(dir(ra + 90, 0)), turn = (start + perDay * days) % 360 * RAD;
    return { pole, x: add(scale(node, Math.cos(turn)), cross(pole, node), Math.sin(turn)) };
}

/** Fürs Infofeld: Länge eines Tags von Mittag zu Mittag (in Tagen der Erde) und Tempo um die Sonne heute in km/h */
export function factsOf(planet) {
    const p = { ...planet, e: planet.E ?? planet.e, M: meanAnomaly(planet, daysNow()) };
    const a = (p.T / 365.256) ** (2 / 3), r = a * (1 - p.e * p.e) / (1 + p.e * Math.cos(anomaly(p)));
    return {
        day: 1 / Math.abs(p.axis[3] / 360 - 1 / p.T),
        speed: TAU * AU_KM / (365.256 * 24) * Math.sqrt(2 / r - 1 / a),
    };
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

/**
 * Der ruhigste Weg für Schwenk und Zoom zugleich (van Wijk und Nuij, „Smooth and efficient zooming and panning“):
 * vom Abstand w0 zum Abstand w1 über die Strecke way. Ist der Weg weit, geht die Kamera unterwegs etwas zurück.
 */
function glide(w0, w1, way) {
    const p = .85, pp = p * p;
    if (way < 1e-3) return { length: Math.abs(Math.log(w1 / w0)) / p, at: k => [k, w0 * (w1 / w0) ** k] };
    const b = (w, sign) => (w1 * w1 - w0 * w0 + sign * pp * pp * way * way) / (2 * w * pp * way);
    const r0 = -Math.asinh(b(w0, 1)), length = (-Math.asinh(b(w1, -1)) - r0) / p;
    return {
        length,
        at: k => {
            const r = p * k * length + r0;
            return [w0 / pp * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0)) / way, w0 * Math.cosh(r0) / Math.cosh(r)];
        },
    };
}

export class SolarScene {
    /** options: { view, tail, speed } als Schlüssel von VIEWS, TAILS und SPEEDS, focus aus FOCUS */
    constructor(canvas, options) {
        this.canvas = canvas;
        this.view = { ...VIEWS[options.view], q: viewRotation(VIEWS[options.view]) };
        this.tail = TAILS[options.tail];
        this.speed = SPEEDS[options.speed];
        this.palette = null; // Schweife in diesen Farben statt in denen der Planeten
        this.real = options.speed === "realistic"; // Umlauf und Eigendrehung in Echtzeit
        this.days = daysNow();       // seit J2000
        this.planets = PLANETS.map(p => orbitOf(this.real ? { ...p, e: p.E ?? p.e } : p, this.days));
        this.time = 0;
        this.travelled = 0;
        this.pace = 1;               // beim Besuch eines Planeten läuft die Zeit langsamer
        this.focus = Math.max(-1, FOCUS.indexOf(options.focus) - 1); // dahin geht es immer wieder zurück
        this.target = this.focus;    // Planet in der Bildmitte, -1 = ganzes System
        this.flight = 1;             // 0..1 auf dem Weg von `start` nach `target`
        this.start = null;           // Kamera beim Abflug
        this.duration = 1;           // Dauer des Flugs in Sekunden
        this.homing = 0;             // Sekunden, seit es in die Ausgangslage zurückgeht
        this.turned = [0, 0, 0, 1];  // so weit hat der Finger gedreht
        this.zoom = 0;               // Logarithmus des Abstands
        this.spin = [0, 0];          // Schwung nach dem Loslassen, Pixel pro Sekunde
        this.held = false;
        this.home = true;            // gleitet in die Ausgangslage zurück (oder ist schon da)
        this.touchedAt = 0;
        this.onLoad = null; // kommt, wenn ein Bild geladen ist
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

    /** Zu einem Planeten fliegen, -1 = zurück zum ganzen System. Geht auch mitten in einem Flug. */
    flyTo(index) {
        if (index === this.target) return;
        const now = this.#pose();
        // Unterwegs zählt der Planet erst als Ausgangspunkt, wenn er näher ist als die Sonne
        const anchor = Math.hypot(...add(now.t, this.#anchor(this.target), -1)) < Math.hypot(...now.t) ? this.target : -1;
        const start = {
            anchor, away: add(now.t, this.#anchor(anchor), -1), // zieht mit dem Planeten weiter, bei dem es losgeht
            q: multiply(this.turned, now.q), d: now.d * Math.exp(this.zoom), o: scale(now.o, this.#centred()), wide: now.wide,
            vt: [0, 0, 0], vd: 0, vq: [0, 0, 0],
        };
        // Beim Planeten dreht sich der Blick mit dessen Umlauf mit, auch noch beim Abflug
        if (Math.hypot(...now.t) > 1e-6) start.turn = multiply(start.q, inverse(planetRotation(now.t)));
        if (this.flight < 1) {
            // Schwung des abgebrochenen Flugs mitnehmen
            const step = Math.min(.002, this.flight), before = this.#pose(this.flight - step), per = 1 / (step * this.duration || 1);
            start.vt = scale(add(now.t, before.t, -1), per);
            start.vd = Math.log(now.d / before.d) * per;
            start.vq = scale(toTurn(multiply(now.q, inverse(before.q))), per);
        }
        this.start = start;
        this.sweep = null;
        // Drehung und Zoom des Fingers stecken jetzt im Startpunkt, sonst liefen zwei Bewegungen gegeneinander
        this.turned = [0, 0, 0, 1];
        this.zoom = 0;
        this.spin = [0, 0];
        this.target = index;
        this.flight = 0;
        this.duration = 1;
        this.duration = Math.min(5.5, 2 + .55 * this.#pose().length);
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
            if (!this.real) for (const p of this.planets) p.M = (p.M + TAU * passed / p.period) % TAU;
        }
        if (this.real) {
            this.days = daysNow();
            for (const p of this.planets) p.M = meanAnomaly(p, this.days);
        }
        this.flight = Math.min(1, this.flight + dt / this.duration);
        if (!this.held && Math.hypot(...this.spin) > 5) {
            this.turnBy(this.spin[0] * dt, this.spin[1] * dt);
            this.spin = scale(this.spin, Math.exp(-dt * 3.5));
        }
        const idle = this.held ? 0 : performance.now() - this.touchedAt;
        if (this.target !== this.focus && idle > PLANET_HOME_AFTER_MS) this.flyTo(this.focus);
        else if ((this.target < 0 || this.target === this.focus) && idle > HOME_AFTER_MS) this.home = true;
        this.homing = this.home ? this.homing + dt : 0;
        if (this.home) {
            const k = 1 - Math.exp(-dt * 2.2 * smooth(0, 1.2, this.homing));
            this.turned = slerp(this.turned, [0, 0, 0, 1], k);
            this.zoom *= 1 - k;
        }
    }

    // ---- Kamera ----

    #anchor(index) { return index < 0 ? [0, 0, 0] : position(this.planets[index]); }

    /** Nah dran verschiebt sich die Bildmitte nicht mehr, dann steht das Ziel genau in der Mitte */
    #centred() { return Math.exp(-Math.abs(this.zoom) * .7); }

    #cameraFor(index) {
        if (index < 0) return { ...this.view, t: [0, 0, 0], wide: 1 };
        const p = this.planets[index], t = position(p);
        return { q: planetRotation(t), t, d: p.r * (index === SATURN ? 13 : 9), o: [0, .03], wide: 0 };
    }

    /**
     * Lage der Kamera ohne das, was der Finger dreht und zoomt. Unterwegs läuft das Ziel im Bogen um die Sonne
     * statt quer hindurch, und die Kamera schaut dabei immer gleich schräg auf das, was gerade in der Mitte ist.
     */
    #pose(flight = this.flight) {
        const b = this.#cameraFor(this.target), a = this.start;
        if (flight >= 1 || !a) return b;
        const k = ease(flight), from = add(this.#anchor(a.anchor), a.away);
        const polar = ([x, y, z]) => ({ r: Math.hypot(x, y, z), l: Math.atan2(y, x), b: Math.atan2(z, Math.hypot(x, y)) });
        let u = polar(from), v = polar(b.t);
        // Die Sonne selbst liegt in keiner Richtung, dort zählt die des anderen Endes
        if (u.r < 1e-6) u = { ...v, r: 0 };
        if (v.r < 1e-6) v = { ...u, r: 0 };
        // Einmal gewählt, bleibt es bei derselben Seite um die Sonne, auch wenn die Planeten weiterziehen
        const sweep = v.l - u.l, last = this.sweep ?? 0;
        this.sweep = sweep - TAU * Math.round((sweep - last) / TAU);
        const path = glide(a.d, b.d, Math.hypot(v.r - u.r, (u.r + v.r) / 2 * Math.hypot(this.sweep, v.b - u.b)));
        const [along, d] = path.at(k);
        const at = (r, l, h) => [r * Math.cos(h) * Math.cos(l), r * Math.cos(h) * Math.sin(l), r * Math.sin(h)];
        const heading = f => planetRotation(at(1, u.l + this.sweep * f, mix(u.b, v.b, f)));
        const turn = slerp(a.turn || multiply(a.q, inverse(heading(0))), multiply(b.q, inverse(heading(1))), k);
        const seconds = flight * this.duration, swing = seconds * Math.exp(-seconds / .45) * (1 - k);
        return {
            t: add(at(mix(u.r, v.r, along), u.l + this.sweep * along, mix(u.b, v.b, along)), a.vt, swing),
            q: multiply(fromTurn(scale(a.vq, swing)), multiply(turn, heading(along))),
            d: d * Math.exp(a.vd * swing),
            o: a.o.map((x, i) => mix(x, b.o[i], k)), wide: mix(a.wide, b.wide, k), length: path.length,
        };
    }

    #aim(width, height) {
        const pose = this.#pose(), aspect = width / height, centred = this.#centred();
        // Ganz leichtes Schwanken, damit auch die Ausgangslage lebt
        const sway = rotation([0, 1, 0], .07 * Math.sin(this.time * .045));
        const rows = toRows(multiply(multiply(sway, this.turned), pose.q));
        const distance = pose.d * Math.exp(this.zoom) * Math.min(2.2, Math.max(1, 1.9 / aspect));
        // Der Sonne und den Planeten weicht die Kamera in weichem Bogen aus
        let target = pose.t;
        const avoid = (centre, room) => {
            const off = add(add(target, scale(rows[2], distance)), centre, -1), way = Math.hypot(...off), near = Math.max(0, 1 - way / room);
            if (near) target = add(target, off, room * near * near / (way || 1));
        };
        avoid([0, 0, 0], SUN_RADIUS * 2.2);
        for (const p of this.planets) avoid(position(p), p.r * 2.6);
        this.camera = {
            rows, distance, target, wide: pose.wide, focal: [2.6 / aspect, 2.6], offset: scale(pose.o, centred),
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

    /** false, wenn es kein WebGL 2 gibt */
    setup() {
        const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: true });
        if (!gl || gl.isContextLost()) return false;
        this.programs = Object.fromEntries(Object.entries(PROGRAMS).map(([name, source]) => [name, SolarScene.#compile(gl, ...source)]));
        this.#buildGeometry(gl);
        this.gl = gl;
        this.#loadMaps(gl);
        return true;
    }

    /** Bis ein Bild da ist, steht an seiner Stelle ein einzelner Bildpunkt in der Farbe des Planeten */
    #loadMaps(gl) {
        /** gray: reine Helligkeit braucht nur einen Kanal, das spart Grafikspeicher */
        const load = (file, color, { width = 0, gray = false, repeat = true } = {}) => {
            const map = { id: gl.createTexture(), width: 1 };
            gl.bindTexture(gl.TEXTURE_2D, map.id);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(color.map(v => Math.round(v * 255))));
            const image = new Image();
            image.src = new URL(`./${file}.webp`, import.meta.url).href;
            image.decode()
                .then(() => width && image.width > width
                    ? createImageBitmap(image, { resizeWidth: width, resizeHeight: width / 2, resizeQuality: "high" }) : image)
                .then(source => {
                    if (this.gl !== gl || gl.isContextLost()) return;
                    gl.bindTexture(gl.TEXTURE_2D, map.id);
                    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
                    if (gray) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source);
                    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
                    gl.generateMipmap(gl.TEXTURE_2D);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    map.width = source.width;
                    if (this.onLoad) this.onLoad();
                })
                .catch(e => console.warn(`Orbit: ${file} fehlt`, e));
            return map;
        };
        const black = [0, 0, 0, 1];
        this.maps = {
            planets: this.planets.map(p => load(p.map, [...p.rgb, 1], { width: 2048 })),
            sun: load("sun", [1, .6, .2, 1]),
            clouds: load("../earth/clouds", black, { gray: true }),
            lights: load("../earth/lights", black, { gray: true, width: 2048 }),
            ring: load("ring", [0, 0, 0, 0], { repeat: false }),
        };
    }

    #bind(unit, map) {
        this.gl.activeTexture(this.gl.TEXTURE0 + unit);
        this.gl.bindTexture(this.gl.TEXTURE_2D, map.id);
    }

    static #compile(gl, vertex, fragment) {
        const program = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX_START + HEAD + vertex], [gl.FRAGMENT_SHADER, FRAGMENT_START + fragment]]) {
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
                if (SAMPLERS.includes(key)) gl.uniform1i(at, v);
                else if (typeof v === "number") gl.uniform1f(at, v);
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
        const px = h / 400, toWorld = this.camera.rows.flat();
        const at = this.planets.map(position), sunward = at.map(p => unit(scale(p, -1)));
        const colors = this.planets.map((p, i) => this.palette ? this.palette[i % this.palette.length] : p.rgb);
        const axes = this.planets.map((p, i) => {
            if (this.real) return bodyAxes(p, this.days);
            const pole = [Math.sin(p.tilt * RAD), 0, Math.cos(p.tilt * RAD)], angle = this.time * (i < 4 ? .12 : .2) + i;
            return { pole, x: add(scale([pole[2], 0, -pole[0]], Math.cos(angle)), [0, 1, 0], Math.sin(angle)) };
        });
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

        // Radien in Pixeln: Wie nah ist man dran?
        const inPixels = (point, radius) => {
            const c = this.camera, depth = c.distance - dot(c.rows[2], add(point, c.target, -1));
            return radius * c.focal[1] / Math.max(depth, .01) * h / 2;
        };
        const near = smooth(.05, .17, inPixels([0, 0, 0], SUN_RADIUS) / h);

        // Schein der Sonne, beim Planeten schwächer, damit das All schwarz bleibt
        const wide = mix(.22, 1, this.camera.wide), glowSize = mix(18, 5, near);
        let set = this.#use("sunGlow", "quad");
        set({ uP: [0, 0, 0], uMinPx: 0, uRad: SUN_RADIUS * glowSize, uSize: glowSize, uNear: near, uTime: this.time % 4000, uLight: wide });
        quad();

        // Kugeln, mit Tiefe
        gl.enable(gl.DEPTH_TEST);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const maps = this.maps;
        this.#bind(0, maps.sun);
        set = this.#use("sun", "quad");
        set({ uP: [0, 0, 0], uRad: SUN_RADIUS, uMinPx: 2, uI: toWorld, uTime: this.time % 4000, uNear: near, uMap: 0 });
        quad();
        this.#bind(1, maps.clouds);
        this.#bind(2, maps.lights);
        this.#bind(3, maps.ring);
        const useBall = () => {
            set = this.#use("ball", "quad");
            set({ uI: toWorld, uMinPx: 1.9 * px, uTime: this.time, uMap: 0, uClouds: 1, uLights: 2, uRings: 3, uRing: RING });
        };
        const ball = i => {
            const p = this.planets[i], { pole, x } = axes[i], air = p.air || NO_AIR;
            this.#bind(0, maps.planets[i]);
            set({
                uP: at[i], uRad: p.r, uKind: i, uC: p.rgb, uSun: sunward[i], uAx: transposed([x, cross(pole, x), pole]),
                uWidth: maps.planets[i].width, uRelief: p.relief, uAir: air.color, uAirLight: air.strength,
                uSoft: Math.min(.24, .02 + air.height * air.strength * 5),
            });
            quad();
        };
        const saturn = this.planets[SATURN], { pole: ringPole, x: ringX } = axes[SATURN];
        const eye = add(add(this.camera.target, scale(this.camera.rows[2], this.camera.distance)), at[SATURN], -1);
        const ring = half => {
            gl.depthMask(false);
            set = this.#use("ring", "quad");
            set({
                uP: at[SATURN], uU: ringX, uV2: cross(ringPole, ringX), uPole: ringPole,
                uRad: saturn.r, uRing: RING, uSun: sunward[SATURN], uEye: unit(eye), uHalf: half, uRings: 3,
            });
            quad();
            gl.depthMask(true);
        };
        // Von hinten nach vorn, sonst bekommt ein Planet vor einem anderen einen schwarzen Rand
        const nearness = at.map(p => dot(this.camera.rows[2], p));
        const order = [...at.keys()].sort((a, b) => nearness[a] - nearness[b]);
        useBall();
        for (const i of order) {
            if (i !== SATURN) { ball(i); continue; }
            // Saturn zwischen den beiden Hälften seiner Ringe, so bleibt sein Rand sauber
            ring(-1);
            useBall();
            ball(SATURN);
            ring(1);
            useBall();
        }

        // Ab hier verdeckt nichts mehr etwas anderes
        gl.depthMask(false);
        gl.blendFunc(gl.ONE, gl.ONE);
        set = this.#use("dust", "near");
        set({ uV: APEX, uGo: this.travelled, uLen: this.speed * .55 });
        gl.drawArrays(gl.TRIANGLES, 0, this.buffers.near.count);

        if (this.tail) {
            set = this.#use("trail", "strip");
            const strength = mix(.55, 1, this.camera.wide);
            /** Breiter Schein und schmaler heller Kern */
            const trail = (values, length, width, minPx, light) => {
                set({ ...values, uL: scale(APEX, length) });
                for (const [f, m, l] of [[3.4, 5, .2], [.6, 1.5, 1]]) {
                    set({ uW: width * f, uMin: minPx * m * px, uA: light * l * strength });
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.buffers.strip.count);
                }
            };
            const sunTail = 60 * this.tail * this.speed;
            // Echtes Verhältnis von Flug zu Umlauf, im Maßstab der Erdbahn: Die Windungen sind dann weit gezogen
            const realDays = sunTail / (GALACTIC_KMH * 24 / AU_KM * PLANETS[2].a);
            trail({ uE: [0, 0, 0], uX: [1, 0, 0], uY: [0, 1, 0], uTurn: 0, uR0: SUN_RADIUS, uC: [1, .62, .24] }, sunTail, .2, 1.8, .7);
            this.planets.forEach((p, i) => {
                const turns = this.real ? realDays / p.T : p.tail * this.tail / p.period;
                trail({ uE: [p.a, p.e, p.M], uX: p.X, uY: p.Y, uTurn: TAU * turns, uR0: p.r, uC: colors[i] },
                    this.real ? sunTail : p.tail * this.tail * this.speed, Math.min(p.r * .5, .085), 1.35, 1.1);
            });
        }

        // Schimmer nur, solange der Planet klein ist, aus der Nähe übernimmt die Atmosphäre
        set = this.#use("glow", "quad");
        set({ uK: 5, uMinPx: 7 * px });
        this.planets.forEach((p, i) => {
            const light = .35 * (1 - smooth(10, 50, inPixels(at[i], p.r)));
            if (light > 0) { set({ uP: at[i], uRad: p.r * 2.1, uC: scale(p.rgb, light) }); quad(); }
        });
        // Ein Hauch näher als die Kugel, sonst fehlt der Schein auf deren geglättetem Rand
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(0, -16);
        set = this.#use("air", "quad");
        set({ uI: toWorld, uMinPx: 0 });
        this.planets.forEach((p, i) => {
            if (!p.air) return;
            const size = 1 + p.air.height * 8;
            set({ uP: at[i], uRad: p.r * size, uSize: size, uSun: sunward[i], uAir: p.air.color, uHeight: p.air.height, uAirLight: p.air.strength });
            quad();
        });
        gl.disable(gl.POLYGON_OFFSET_FILL);
    }
}
