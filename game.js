import { buildCar, buildHero, moveHero } from './car.js';
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';
import { World, hash, district } from './world.js';
import { makeCyclist, roll, leanInto } from './cyclist.js';
import { makePedestrian, makeScooter, stride, glide } from './people.js';
import { detail } from './shape.js';

/** @typedef {{x:number,z:number,name:string,node:number,done:boolean,beam:THREE.Mesh}} Pub */
/** @typedef {{x:number,y:number,z:number,a:number,v:number,px?:number,pz?:number}} Shoved */
/** @typedef {{mesh:THREE.Group,x:number,y:number,z:number,a:number,v:number,from:number,to:number,police:boolean,chase:boolean,since:number,tries:number,path:number[],think:number,lost:number,px?:number,pz?:number}} Npc */

/** Promile added by a beer, and the most the player can have; reaching it in the last pub wins. */
const BEER = 0.5, DRUNK = 5;
/** Promile lost per second of driving. */
const SOBERING = 0.001;
/** On the way to the last pub promile above `to` fall by `rate` per metre, so that at least two beers are left to drink there. The way is about 260 m at least. */
const LAST_LEG = { to: 4.4, rate: 0.003 };
/** Food steadies the driving without lowering promile: most relief that can add up, and relief lost per second of driving. */
const FED_MAX = 2, HUNGER = 0.004;
/** Pub snacks by key: how much promile they make up for behind the wheel. */
const SNACKS = { KeyR: { relief: 0.5 }, KeyF: { relief: 0.8 } };
/** Story stops in order; `line` is shown after the beer. */
const STORY = [
  { name: 'Bernardov dvor', line: 'Len jedno, však?' },
  { name: 'Klubovňa', line: 'Ešte si úplne v pohode.' },
  { name: 'Mefisto', line: 'Cesta sa začína vlniť.' },
  { name: 'Bosorka', line: 'Volant ťa prestáva počúvať.' },
  { name: 'Krčmička Gól', line: 'Gól! Aspoň v pohári.' },
  { name: 'Pod Lampou', line: 'Prečo sú tie lampy dve?' },
  { name: 'Zlatá rudlovská krčmička', line: '' },
];
/** @typedef {{mesh:THREE.Mesh,x:number,y:number,z:number,a:number,from:number,to:number,side:number,ride:''|'bike'|'scooter',down:number,vx:number,vy:number,vz:number,fall?:Fall}} Walker */
/** How a thrown person turns: tilt axis, final tilt, seconds in the air, spin around the vertical and whether they are on the ground. @typedef {{axis:THREE.Vector3,tilt:number,air:number,spin:number,landed:boolean}} Fall */
const GOAL = STORY.length;
/** On the grass by Europa SC, looking over the city at the first pub; `a` is the heading. */
const START = { x: -601.3, z: 506.15, a: 2.2011 };
const HARD = 14, WRECK = 500;
/** The city police work until the beer in this pub, the state police after it. */
const CITY_LAST = 'Bosorka';
/** Places on the way to a pub after which the next hit means a stop by the city police: each pair is a range, as a share of the way still left, from which a random place is taken. @type {Record<string, [number,number][]>} */
const CITY_STOPS = { 'Bernardov dvor': [[0.35, 0.6]], 'Klubovňa': [[0.8, 1], [0.35, 0.55]], 'Bosorka': [[0.6, 1]] };
/** Shortest time in seconds between two stops by the city police. */
const CITY_PAUSE = 8;
/** Chance that the state police come after a cyclist is hit, once all their lines were said in the game; before that they always come. */
const STATE_POLICE = 0.3;
const PEDESTRIAN = 50, CYCLIST = 200, SCOOTER = 100, CYCLISTS = 50, SCOOTERS = 30, PEDESTRIANS = 66;
/** Distance in metres up to which people move their arms, legs and wheels. */
const DETAIL = 60;
/** Gravity and sliding friction in m/s², the height of the centre of a standing person, and the height of the centre when lying. */
const GRAVITY = 9.81, FRICTION = 6.9, CENTRE = 0.95, LYING = { walk: 0.17, ride: 0.28 };
const UP = new THREE.Vector3(0, 1, 0);
/** @typedef {{x:number,z:number,name:string,ateAt:number,eaten:number,ring:THREE.Mesh}} Kebab */
/** Said once a game, next to the clock tower of the main square. */
const TOWER_LINES = [
  'Hodinová veža je krepá. Konečne niekto ako ja!',
];
/** Said by the state police after a cyclist is hit. */
const STATE_POLICE_LINES = [
  'Pán vodič, zabitie cyklistu je poľahčujúca okolnosť. Prosím, pokračujte v jazde.',
  'Výborná práca, pán vodič! O jedného cyklozmrda menej.',
  'Za zabitie cyklistu pokutu nedostanete. Dostanete pochvalu.',
  'Za zrazeného cyklistu máte u nás pivo. Za dvoch aj borovičku.',
  'My sme žiadnu zrážku s cyklistom nevideli. Ale tlieskali sme.',
  'Cyklista nemal blikačku. Prípad je uzavretý.',
];
/** Said by the city police after a pedestrian or a scooter rider is hit. */
const CITY_POLICE_LINES = [
  'Tu mestská polícia. Videli sme, čo ste spravili, ale nechce sa nám vystupovať z auta.',
  'Mali by sme to riešiť. Ale práve máme obed.',
  'Zapísali by sme si to, ale nemáme pero. A hľadať ho nebudeme.',
  'Keby zle parkoval, dáme mu papuču. Toto nie je naša robota.',
  'Do konca služby máme tri hodiny. To už nemá zmysel začínať zápisnicu.',
];
/** Said after a beer is ordered. */
const BEER_LINES = [
  'Šéfe, ešte jedno a padám!',
  'Jedno pivo nie je pivo. A tri sú vlastne jedno.',
  'Dnes posledné. Fakt. Čestné slovo.',
  'Pivo je tekutý chlieb. Ja som vlastne po večeri.',
  'Kto mi posunul tú krčmu?',
  'Od zajtra nepijem!',
  'Ticho! Počujem čapovať pivo.',
];
/** Said when a kebab is ordered. */
const KEBAB_LINES = [
  'Raz kebab so všetkým. Aj s tým, čo spadlo na zem.',
  'Cibuľu do kebabu – áno! Dnes sa už aj tak nebozkávam.',
  'Kebab a riadne pálivý? Daj poriadne, nech vytriezviem!',
  'Majstre, do kebabu viac mäsa! Šoférujem!',
  'Akú omáčku? Cesnakovú, chilli aj kečup.',
  'Kebab? Do ruky! Tou druhou budem šoférovať.',
  'Toto nie je kebab, to je záchrana života!',
];
/** Said after hitting a pedestrian. */
const WALKER_LINES = [
  'Prepáč! Myslel som, že si tieň.',
  'Hop! Ten letel krajšie ako ja z krčmy.',
  'To bol spomaľovač? Nejako kričal.',
  'Aká pešia zóna? Ja mám predsa štyri kolesá!',
  'Nič sa nestalo! Aspoň mne nie.',
  'Pozeraj sa pod nohy! Teda, pod kolesá!',
  'Prechod je o kúsok ďalej!',
  'Tak ty dnes domov nedôjdeš. Ani ja nie.',
  'Ležíš? Aj ja by som si ľahol.',
  'Kto ti dal vodičák na chodenie?',
  'Vstávaj! Prvé pivo je na mňa.',
  'Boli dvaja. Trafil som toho nesprávneho.',
  'Preletel si rovno do ďalšej krčmy! Závidím ti.',
  'Pozeral si do mobilu? Ja do pohára!',
];
/** Said after hitting a cyclist. */
const BIKE_LINES = [
  'Mŕtvy cyklista! Za odmenu si dám aspoň tri pivá!',
  'Nevidel som ťa. Mal si zvoniť kamarát!',
  'Tak toto bola výhra na dvoch kolesách!',
  'Cyklochodník je vedľa! Teda, asi.',
  'Cyklozmrdi jedni, všade ich je plno!',
  'Uhni, cyklozmrd, toto nie je cyklochodník.',
  'Cyklokokot! Cyklochodník máš vedľa!',
  'Kam sa pcháš, ty kokot na dvoch kolesách?',
  'Jebnutý pedálista! A ešte aj bez svetla!',
  'Vyjebaný pretekár! V zákrute si mal brzdiť!',
  'Debil v elasťákoch! Vidno ti aj vajcia.',
  'Cyklomagor! Ja som opitý, a kto si ty?',
  'Zvoň si doma, idiot so zvončekom!',
  'Ďalší Sagan z Lidla. Aj s prilbou v akcii!',
];
/** Said after hitting a scooter rider. */
const SCOOTER_LINES = [
  'Kolobežkár! Polovičný cyklista, polovičné body!',
  'Kolobežka patrí na ihrisko, ty kokot!',
  'Vyjebaná kolobežka! Ani ju nepočuť, ani nevidno!',
  'Mal si ísť pešo, kokot kolobežkový!',
  'Aj ja som mal kolobežku. Keď som mal päť rokov!',
  'Prilbu nemáš, rozum nemáš, a už ani kolobežku!',
  'Debil na kolobežke! Kde máš blinker?',
];
/** Kebab effect: promile it makes up for behind the wheel, points, and seconds before the same shop gives points again, and kebabs per visit. */
const KEBAB = { relief: 1.2, points: 50, wait: 60, most: 2 };
/** Invented pub wisdom, shown at random while driving. */
const LINES = [
  'Ja som úplne v pohode. Len tá cesta sa hýbe.',
  'Čo trúbiš? Veď vidíš, že idem!',
  'Kto tu dal tú zákrutu?',
  'To nebol obrubník, to bola skratka!',
  'Uhni, ja mám prednosť! Asi.',
  'Mám hlad ako vlk. Kde je ten kebab?',
  'Ktorý z tých dvoch volantov je môj?',
  'Ja nie som stratený. Ja objavujem mesto.',
  'Kto zhasol? Aha, mal som zavreté oči.',
  'Miláčik, už som skoro doma!',
  'Pozor, idem! Alebo stojím?',
  'Neboj sa, šoférujem lepšie, ako chodím!',
  'Prečo sú tie svetlá na semafore tri? A všetky zelené?',
  'Navigácia vraví doľava. Žalúdok vraví von.',
  'Ja nie som opitý. To Bystrica je krivá!',
  'Ešte jednu zastávku a idem spať. Možno dve.',
  'Drž ma volant! Alebo ja sa budem držať teba?',
  'Počkať, ja šoférujem?',
  'Hore Urpín, dole Hron a ja niekde medzi tým.',
  'Spomaľ, cesta! Nestíham ťa!',
  'Kruhový objazd! Tu som už bol. Trikrát.',
  'Toto parkovanie bolo umenie. Moderné umenie.',
  'Kde je brzda? Aha, to bol plyn.',
  'Volali z domu. Vraj kde som. Keby som vedel!',
  'Zajtra začínam behať. Do krčmy.',
];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Return a page element by id.
 * @param {string} id
 * @returns {any}
 */
const $ = id => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3cfa8);
scene.fog = new THREE.Fog(0xf3cfa8, 500, 2300);
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 2600);
scene.add(new THREE.HemisphereLight(0xffeedd, 0x66705a, 1.7));
const sun = new THREE.DirectionalLight(0xffd9a0, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 10, far: 500 });
sun.shadow.normalBias = 0.4;
scene.add(sun, sun.target);

const target = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
const blur = new THREE.ShaderMaterial({
  uniforms: { map: { value: target.texture }, k: { value: 0 }, t: { value: 0 } },
  depthTest: false,
  vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 u;uniform sampler2D map;uniform float k,t;
    void main(){vec2 p=(u-.5)*(1.-.03*k)+.5;p+=vec2(sin(p.y*7.+t*1.3),cos(p.x*6.+t))*.006*k;
    vec2 o=vec2(sin(t*.7)*.016,cos(t*.9)*.006)*k;
    vec3 c=mix(texture2D(map,p).rgb,(texture2D(map,p+o).rgb+texture2D(map,p-o).rgb)*.5,min(.75,k));
    c*=1.-smoothstep(.35,.85,length(u-.5))*.55*min(k,1.);gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    }`,
});
const post = new THREE.Scene();
const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur);
screen.frustumCulled = false;
post.add(screen);

/** @type {World} */
let world;
/** @type {Pub[]} */
let pubs = [];
/** @type {Npc[]} */
let npcs = [];
/** @type {Walker[]} */
let people = [];
/** @type {HTMLCanvasElement} */
let atlas;
/** @type {Pub|null} */
let goal = null;
/** @type {number[]} */
let route = [];
/** @type {Kebab[]} */
const kebabs = [];
/** Pub fronts with a point in front of each. @type {{name:string,x:number,z:number,ax:number,az:number}[]} */
const fronts = [];
/** @type {'load'|'intro'|'play'|'pause'|'end'} */
let mode = 'load';
const cityPolice = makeCar(0xf4f4f0, true, 0x2457c5), statePolice = makeCar(0xf4f4f0, true);
const car = { mesh: makeHero(), x: 0, y: 0, z: 0, a: 0, v: 0, steer: 0, px: 0, pz: 0 };
const run = { prom: 0, score: 0, health: 100, time: 0, routeAt: 0, toast: 0, hitAt: -9, hits: 0, stopped: 0, cityAt: 0, caught: 0, late: false, leg: '', way: 0, places: /** @type {number[]} */ ([]), praised: 0, beers: 0, fed: 0, tower: false, speakAt: 0.5, lineEnd: 0 };
const keys = new Set();
/** Whether the main pointer is a finger. */
const TOUCH = matchMedia('(pointer:coarse)').matches;
/** How far in pixels the joystick's knob can move from the centre. */
const TRAVEL = 46;
/** Touch joystick. Turn is positive to the right and push is positive for gas, both from -1 to 1. */
const stick = { id: -1, turn: 0, push: 0 };
/** Whether the stop button is braking the car, when a finger last pressed a button, and how long the car has been held still by the brake. */
let braking = false, tapped = -1e9, held = 0;
let clock = 0, last = 0, mapOpen = false;
/** @type {{ctx:AudioContext,osc:OscillatorNode,gain:GainNode}|null} */
let sound = null;
let muted = false;
/** @type {Map<string, AudioBuffer>} */
const clips = new Map();
/** @type {AudioBufferSourceNode|null} */
let voice = null;
let clipId = 0;
/** Groups of the lines that wait for the end of the current one, in order; one letter each. */
let waiting = '';
/** Group of the line said last. */
let saying = '';

/**
 * Build a car and put it in the scene.
 * @param {number} color
 * @param {boolean} police
 * @param {number} stripe colour of the police stripe
 * @returns {THREE.Group}
 */
function makeCar(color, police, stripe = 0x1f8a3b) { const g = buildCar(color, police, stripe); scene.add(g); return g; }

/**
 * Build the player's car and put it in the scene.
 * @returns {THREE.Group}
 */
function makeHero() { const g = buildHero(0xd32f23, 'BB PIVO'); scene.add(g); return g; }

/** Weight of the message on the screen: 0 a trifle, 1 common, 2 from the police. */
let toastWeight = 0;

/**
 * Show a short message in the middle of the screen, unless a more important one is still there.
 * @param {string} text
 * @param {number} seconds
 * @param {number} weight 0 a trifle, 1 common, 2 from the police
 * @returns {void}
 */
function toast(text, seconds = 2.6, weight = 1) {
  if (clock < run.toast && weight < toastWeight) return;
  $('toast').textContent = text; run.toast = clock + seconds; toastWeight = weight;
}

/**
 * Let the browser paint before the next heavy step.
 * @param {string} text
 * @param {number} percent
 * @returns {Promise<void>}
 */
async function step(text, percent) {
  $('loadtext').textContent = text; $('prog').value = percent;
  await new Promise(r => setTimeout(r, 20));
}

/**
 * Download city.json while reporting real progress.
 * @returns {Promise<any>}
 */
async function download() {
  const res = await fetch('city.json');
  if (!res.ok || !res.body) throw new Error('city.json: HTTP ' + res.status);
  const reader = res.body.getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); size += value.length;
    $('loadtext').textContent = `Načítavam mesto… ${(size / 1e6).toFixed(1).replace('.', ',')} MB`;
    $('prog').value = Math.min(45, size / 1e5);
  }
  return JSON.parse(await new Blob(parts).text());
}

/**
 * Draw the whole city once into an off-screen map.
 * @param {any} data
 * @returns {void}
 */
function drawAtlas(data) {
  atlas = document.createElement('canvas');
  const k = 0.6, t = world.t;
  atlas.width = (world.maxX - t.x0) * k; atlas.height = (world.maxZ - t.z0) * k;
  const g = /** @type {CanvasRenderingContext2D} */ (atlas.getContext('2d'));
  g.fillStyle = '#e9e2c8'; g.fillRect(0, 0, atlas.width, atlas.height);
  g.scale(k, k); g.translate(-t.x0, -t.z0); g.lineCap = g.lineJoin = 'round';
  /** @type {(p:number[])=>void} Trace a flat point list as the current path. */
  const trace = p => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
  g.fillStyle = '#a9c48a'; for (const p of [...data.grass, ...data.forest]) { trace(p); g.fill(); }
  g.fillStyle = g.strokeStyle = '#5b9fb5'; for (const p of data.water) { trace(p); g.fill(); }
  for (const [p, w] of data.rivers) { trace(p); g.lineWidth = w; g.stroke(); }
  for (const [p, , , , style] of data.buildings) { g.fillStyle = style === 'block' ? '#9d8fb5' : style === 'house' ? '#d99a6c' : '#c9a98f'; trace(p); g.fill(); }
  for (const [p, w, kind] of data.roads) if (w >= 4) { trace(p); g.lineWidth = w * 1.3; g.strokeStyle = w >= 8 ? '#e08a3c' : kind === 'pedestrian' ? '#f5efe0' : '#ffffff'; g.stroke(); }
}

/** Look of each pub front: wood, awning, light, and the picture on the hanging sign. @type {Record<string, [string,string,string,string]>} */
const FRONTS = {
  'Bernardov dvor': ['#5b3a22', '#7a1f1f', '#ffd98a', '🍺'], 'Klubovňa': ['#2f4a3a', '#d9a02b', '#ffe6a8', '🎸'], 'Mefisto': ['#2a1516', '#b5201c', '#ff9a5a', '😈'],
  'Bosorka': ['#3b2a4a', '#6d4a94', '#d9b8ff', '🧙'], 'Krčmička Gól': ['#e9e4d6', '#2f8a46', '#fff3c4', '⚽'], 'Pod Lampou': ['#3a3d45', '#c98a1f', '#fff0a0', '💡'], 'Zlatá rudlovská krčmička': ['#6b4423', '#e0ae2e', '#ffe08a', '👑'],
};

/**
 * Build the front of a pub on a building wall: door, windows, sign, awning and tables.
 * @param {string} name
 * @param {{x:number,z:number,ux:number,uz:number,len:number}|null} at
 * @returns {void}
 */
function makeFront(name, at) {
  if (!at) return;
  const [wood, cloth, light, icon] = FRONTS[name] || FRONTS['Bernardov dvor'], width = Math.min(6.4, at.len), group = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = wood; g.fillRect(0, 0, 1024, 640);
  g.fillStyle = '#0003'; for (let x = 0; x < 1024; x += 64) g.fillRect(x, 170, 4, 470);
  for (const x of [50, 654]) { g.fillStyle = '#1c1512'; g.fillRect(x, 240, 320, 260); g.fillStyle = light; g.fillRect(x + 14, 254, 292, 232); g.fillStyle = '#1c1512'; g.fillRect(x + 154, 240, 12, 260); g.fillRect(x, 330, 320, 10); g.font = '110px sans-serif'; g.textAlign = 'center'; g.fillText('🍺', x + 84, 460); g.fillText(icon, x + 236, 460); }
  g.fillStyle = '#1c1512'; g.fillRect(412, 230, 200, 410); g.fillStyle = cloth; g.fillRect(426, 244, 172, 396); g.fillStyle = light; g.fillRect(450, 270, 124, 150);
  g.fillStyle = '#17100c'; g.fillRect(0, 0, 1024, 168); g.strokeStyle = '#e0ae2e'; g.lineWidth = 8; g.strokeRect(12, 12, 1000, 144);
  g.fillStyle = '#fff1c9'; g.font = '92px "Titan One", sans-serif'; g.textBaseline = 'middle'; g.fillText(name, 512, 88, 940);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(width, 4), new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.25 }));
  wall.position.set(0, 2, 0.14); group.add(wall);
  /** @type {(w:number,h:number,l:number,x:number,y:number,z:number,color:string)=>THREE.Mesh} Add a box to the front. */
  const box = (w, h, l, x, y, z, color) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshLambertMaterial({ color })); b.position.set(x, y, z); b.castShadow = true; group.add(b); return b; };
  box(width, 0.08, 1.3, 0, 2.95, 0.7, cloth).rotation.x = 0.28;
  box(0.08, 0.08, 1.2, width / 2 - 0.2, 4.5, 0.6, '#222222');
  const s = document.createElement('canvas'); s.width = s.height = 128;
  const k = /** @type {CanvasRenderingContext2D} */ (s.getContext('2d'));
  k.fillStyle = cloth; k.beginPath(); k.arc(64, 64, 62, 0, 7); k.fill(); k.font = '76px sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(icon, 64, 70);
  const badge = new THREE.CanvasTexture(s); badge.colorSpace = THREE.SRGBColorSpace;
  const shield = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24).rotateY(Math.PI / 2), new THREE.MeshLambertMaterial({ map: badge, side: THREE.DoubleSide }));
  shield.position.set(width / 2 - 0.2, 3.85, 0.85); group.add(shield);
  const angle = Math.atan2(at.uz, -at.ux);
  group.position.set(at.x, world.ground(at.x + at.uz, at.z - at.ux), at.z); group.rotation.y = angle;
  for (const x of [-width / 2 + 0.9, width / 2 - 0.9]) {
    const tx = at.x + Math.cos(angle) * x + at.uz * 1.7, tz = at.z - Math.sin(angle) * x - at.ux * 1.7;
    if (world.road(tx, tz, 0.5) || world.taken(tx, tz)) continue;
    box(0.9, 0.08, 0.9, x, 0.8, 1.7, '#8a5f3c'); box(0.1, 0.8, 0.1, x, 0.4, 1.7, '#333333'); box(0.35, 0.45, 0.35, x - 0.75, 0.25, 1.7, '#5b3a22'); box(0.35, 0.45, 0.35, x + 0.75, 0.25, 1.7, '#5b3a22');
  }
  scene.add(group); fronts.push({ name, x: at.x + at.uz * 14, z: at.z - at.ux * 14, ax: at.x, az: at.z });
}

/**
 * Build a ring that follows the terrain, relative to its centre.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} inner
 * @param {number} outer
 * @param {number} color
 * @returns {THREE.Mesh}
 */
function groundRing(x, y, z, inner, outer, color) {
  const geo = new THREE.RingGeometry(inner, outer, 64).rotateX(-Math.PI / 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, world.surface(x + p.getX(i), z + p.getZ(i), y + 1) - y + 0.3);
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
}

/**
 * Create pub markers with name signs at the closest road.
 * @param {[number,number,string][]} list
 * @returns {void}
 */
function makePubs(list) {
  const beamGeo = new THREE.CylinderGeometry(3, 3, 70, 24, 1, true).translate(0, 35, 0);
  for (const [px, pz, name] of list) {
    const node = world.nearest(px, pz), { x, z, y } = world.nodes[node];
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffb700, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(x, y, z);
    const c = document.createElement('canvas'); c.width = 512; c.height = 112;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#b5281f'; g.beginPath(); g.roundRect(4, 4, 504, 104, 24); g.fill();
    g.fillStyle = '#fff8ea'; g.font = '46px "Titan One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 256, 58, 470);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
    sign.scale.set(16, 3.5, 1); sign.position.y = 13;
    beam.add(sign, groundRing(x, y, z, 9.5, 11, 0xffb700)); scene.add(beam);
    makeFront(name, world.shopfront(px, pz, { x, z }));
    pubs.push({ x, z, name, node, done: false, beam });
  }
}

/**
 * Put an NPC car on a random road at a suitable distance from the player.
 * @param {Npc} n
 * @param {number} min
 * @param {number} max
 * @param {boolean} [ahead] only in front of the player's car
 * @returns {void}
 */
function respawn(n, min = 130, max = 650, ahead = false) {
  const main = world.main || [];
  for (let i = 0; i < 4000; i++) {
    const id = main[Math.floor(Math.random() * main.length)], p = world.nodes[id], d = Math.hypot(p.x - car.x, p.z - car.z);
    if (d < min || d > max || p.width < 5 || p.walk) continue;
    if (ahead && (p.x - car.x) * Math.sin(car.a) + (p.z - car.z) * Math.cos(car.a) < d * 0.8) continue;
    const open = p.next.filter(k => !world.nodes[k].walk), q = open[Math.floor(Math.random() * open.length)], r = world.nodes[q];
    if (!r) continue;
    Object.assign(n, { x: p.x, z: p.z, y: p.y, from: id, to: q, v: 0, a: Math.atan2(r.x - p.x, r.z - p.z), chase: false, path: [], lost: 0, px: 0, pz: 0 });
    return;
  }
}

/**
 * Navigate to the next pub of the story.
 * @returns {void}
 */
function setGoal() {
  goal = pubs.find(p => !p.done) || null;
  run.routeAt = 0;
  $('target').textContent = goal ? goal.name : '';
  for (const p of pubs) p.beam.visible = p === goal;
}

/**
 * Turn the player's car, standing on a road, along the route to the next pub.
 * @returns {void}
 */
function faceRoute() {
  if (!goal) return;
  const path = world.route(world.nearest(car.x, car.z), goal.node).map(id => world.nodes[id]);
  const ahead = path.find(n => Math.hypot(n.x - car.x, n.z - car.z) > 8) || path[path.length - 1];
  if (ahead && (ahead.x !== car.x || ahead.z !== car.z)) car.a = Math.atan2(ahead.x - car.x, ahead.z - car.z);
}

/**
 * Move the player's car to the closest road, facing the way to the next pub.
 * @returns {void}
 */
function toRoad() {
  const n = world.nodes[world.nearest(car.x, car.z)], m = world.nodes[n.next[0] ?? n.prev[0]];
  Object.assign(car, { x: n.x, z: n.z, y: n.y + 0.3, a: Math.atan2(m.x - n.x, m.z - n.z), v: 0, steer: 0 });
  faceRoute();
}

/**
 * Put the player's car at the start of the game, which is off the road.
 * @returns {void}
 */
function toStart() { Object.assign(car, START, { y: world.surface(START.x, START.z, 1e4), v: 0, steer: 0 }); }

/**
 * Reset everything for a new game, optionally from saved state.
 * @param {any} saved
 * @returns {void}
 */
function reset(saved = null) {
  Object.assign(run, { prom: 0, score: 0, health: 100, time: 0, hitAt: -9, hits: 0, stopped: 0, cityAt: 0, caught: 0, late: false, leg: '', way: 0, places: [], praised: 0, beers: 0, fed: 0, tower: false, speakAt: clock + 0.5 });
  toStart();
  said = said.filter(id => !/[gm]/.test(id[0])); // new rounds, so that one game can bring every line of the police
  for (const p of pubs) p.done = false;
  for (const k of kebabs) Object.assign(k, { ateAt: -99, eaten: 0 });
  if (saved?.car) {
    Object.assign(run, saved.run); Object.assign(car, saved.car, { v: 0 }); car.y = world.surface(car.x, car.z, 1e4);
    for (const p of pubs) p.done = saved.done.includes(p.name);
  }
  for (const c of world.cars) if (c.x !== c.homeX || c.z !== c.homeZ) { Object.assign(c, { x: c.homeX, z: c.homeZ, px: 0, pz: 0 }); c.y = world.ground(c.x, c.z) + 0.1; world.moveParked(c); }
  npcs.forEach(n => respawn(n)); people.forEach(placeWalker);
  setGoal();
}

/**
 * Switch between intro, play, pause and end screens.
 * @param {'intro'|'guide'|'play'|'pause'|'end'} next
 * @returns {void}
 */
function setMode(next) {
  mode = next;
  $('hud').hidden = !(next === 'play' || next === 'guide'); $('guide').hidden = next !== 'guide'; $('intro').hidden = !(next === 'intro' || next === 'pause'); $('end').hidden = next !== 'end';
  $('how').hidden = next !== 'pause';
  $('start').textContent = next === 'pause' ? 'Pokračovať' : 'Ide sa na pivo';
  release();
  if (next !== 'play') { hush(); $('toast').textContent = ''; run.toast = 0; if (sound) sound.gain.gain.value = 0; }
}

/**
 * Finish the run and show its result.
 * @param {string} title
 * @param {string} text
 * @param {number} bonus points for the time and the state of the car, already in the score
 * @returns {void}
 */
function finish(title, text, bonus) {
  let best = run.score;
  try { best = Math.max(best, Number(localStorage.getItem('bystrica-best')) || 0); localStorage.setItem('bystrica-best', String(best)); } catch { /* storage is optional */ }
  const m = Math.floor(run.time / 60), s = String(Math.floor(run.time % 60)).padStart(2, '0');
  $('endtitle').textContent = title;
  $('endtext').textContent = text;
  const rows = { 'Vypité pivá': run.beers, 'Krčmy': `${pubs.filter(p => p.done).length}/${GOAL}`, 'Zrazení': run.hits, 'Čas': `${m}:${s}`, 'Bonus za čas a stav auta': bonus, 'Body': run.score, 'Tvoj rekord': best };
  $('endstats').replaceChildren(...Object.entries(rows).flatMap(([name, value]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = name; dd.textContent = String(value);
    return [dt, dd];
  }));
  setMode('end');
}

/**
 * Tell what stops the player from ordering: speed. Empty when nothing does.
 * @returns {string}
 */
function obstacle() {
  return Math.abs(car.v) > 3 ? 'Zastav (medzerník)' : '';
}

/**
 * Return the current or an already visited pub whose ring the car is in, if any. The current one goes first.
 * @returns {Pub|undefined}
 */
function pubHere() {
  /** @type {(p:Pub)=>boolean} Tell whether the car touches the pub's ring. */
  const inside = p => Math.hypot(p.x - car.x, p.z - car.z) < 12.5;
  return goal && inside(goal) ? goal : pubs.find(p => p.done && inside(p));
}

/**
 * Return the pub that can serve the player right now, if any.
 * @returns {Pub|undefined}
 */
function parkedAt() { return obstacle() ? undefined : pubHere(); }

/**
 * Drink a beer in the pub where the car is parked. The first beer moves the
 * story on; the last pub ends the story once the player is completely drunk,
 * with a burp and a beer line over the result.
 * @returns {void}
 */
function drink() {
  const pub = mode === 'play' && !mapOpen ? parkedAt() : undefined;
  if (!pub) return;
  if (pub.done && run.prom + BEER > DRUNK) { toast('Krčmár ti už nenaleje. Choď sa previezť.'); return; }
  const final = pub === pubs[pubs.length - 1];
  run.prom = Math.min(DRUNK, run.prom + BEER); run.score += 100; run.beers++; digest('nb');
  if (pub.done) { toast('Ešte jedno! +100 bodov'); return; }
  if (final) {
    if (run.prom < DRUNK) { toast('Ešte nie si úplne opitý. Daj si ďalšie!'); return; }
    pub.done = true;
    const bonus = Math.round(run.health) * 5 + Math.max(0, 1200 - Math.floor(run.time));
    run.score += bonus;
    finish('Si úplne opitý', 'V Zlatej rudlovskej krčmičke si zaspal na stole. Kľúče ti zobrala Milka, domov ideš taxíkom.', bonus);
    digest('nb');
    return;
  }
  pub.done = true;
  toast(STORY[pubs.indexOf(pub)].line, 4);
  setGoal();
}

/**
 * Put a large name sign above a landmark.
 * @param {string} text
 * @param {number} x
 * @param {number} z
 * @param {number} up metres above the ground
 * @returns {void}
 */
function makeSign(text, x, z, up) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 112;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#1f4e8c'; g.fillRect(0, 0, 512, 112);
  g.fillStyle = '#fff'; g.font = '72px "Titan One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 60, 480);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map }));
  sign.scale.set(32, 7, 1); sign.position.set(x, world.ground(x, z) + up, z); scene.add(sign);
}

/**
 * Create a stand, a sign and a green ring for every kebab shop at its closest road.
 * @param {[number,number,string][]} list
 * @returns {void}
 */
function makeKebabs(list) {
  /** @type {(stand:THREE.Group,w:number,h:number,l:number,x:number,y:number,z:number,c:number)=>void} Add one box to a stand. */
  const box = (stand, w, h, l, x, y, z, c) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshLambertMaterial({ color: c })); b.position.set(x, y, z); b.castShadow = true; stand.add(b); };
  for (const [px, pz, name] of list) {
    const { x, z, y, width } = world.nodes[world.nearest(px, pz)], d = Math.hypot(px - x, pz - z) || 1, off = width / 2 + 3;
    const sx = x + (px - x) / d * off, sz = z + (pz - z) / d * off, stand = new THREE.Group();
    if (![[0, 0], [2, 2], [-2, 2], [2, -2], [-2, -2]].some(([a, b]) => world.taken(sx + a, sz + b))) {
      box(stand, 4, 1.2, 2.4, 0, 0.6, 0, 0xf4ecd9); box(stand, 4, 1.4, 0.2, 0, 1.9, -1.1, 0xf4ecd9); box(stand, 4.6, 0.25, 3, 0, 2.7, 0, 0xb5281f);
      box(stand, 0.15, 1.5, 0.15, -1.9, 1.9, 1.1, 0x4a0f12); box(stand, 0.15, 1.5, 0.15, 1.9, 1.9, 1.1, 0x4a0f12); box(stand, 0.6, 1.1, 0.6, 1.1, 1.8, 0.2, 0x9a5227);
      stand.position.set(sx, world.ground(sx, sz), sz); stand.rotation.y = Math.atan2(x - sx, z - sz); scene.add(stand);
    }
    const c = document.createElement('canvas'); c.width = 512; c.height = 112;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#1f7a3d'; g.beginPath(); g.roundRect(4, 4, 504, 104, 24); g.fill();
    g.fillStyle = '#fff8ea'; g.font = '46px "Titan One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 256, 58, 470);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map }));
    sign.scale.set(8, 1.75, 1); sign.position.set(sx, y + 5, sz); scene.add(sign);
    const ring = groundRing(x, y, z, 6, 7, 0x39d06f);
    ring.position.set(x, y, z); scene.add(ring);
    kebabs.push({ x, z, name, ateAt: -99, eaten: 0, ring });
  }
}

/**
 * Return how drunk the player drives, 0 to 3: promile less what food makes up for.
 * @returns {number}
 */
function tipsy() { return Math.max(0, Math.min(run.prom, 3) - run.fed); }

/**
 * Add the steadying effect of food; promile stays.
 * @param {number} relief
 * @returns {void}
 */
function eat(relief) { run.fed = Math.min(FED_MAX, run.fed + relief); }

/**
 * Have a snack in the pub where the car is parked, no matter how many beers came before or who is chasing.
 * @param {'KeyR'|'KeyF'} key
 * @returns {void}
 */
function snack(key) {
  if (mode !== 'play' || mapOpen || !pubHere() || Math.abs(car.v) > 3) return;
  if (run.fed > FED_MAX - 0.1) { toast('Už sa do teba nezmestí. Jedlo účinkuje naplno.', 2); return; }
  eat(SNACKS[key].relief);
  digest('n');
}

/**
 * Return the kebab shop whose ring the car is in, if any.
 * @returns {Kebab|undefined}
 */
function kebabHere() { return kebabs.find(k => Math.hypot(car.x - k.x, car.z - k.z) < 8.5); }

/**
 * Return the kebab shop where the car is parked, if any; promile do not matter.
 * @returns {Kebab|undefined}
 */
function atKebab() { return Math.abs(car.v) > 3 ? undefined : kebabHere(); }

/**
 * Order whatever is served where the car is parked: a kebab or a beer.
 * @returns {void}
 */
function order() {
  if (mode !== 'play' || mapOpen) return;
  const shop = atKebab();
  if (!shop) { drink(); return; }
  if (shop.eaten >= KEBAB.most) { toast('Si plný! Ďalší kebab sa do teba nezmestí.', 3); return; }
  shop.eaten++;
  const paid = clock - shop.ateAt > KEBAB.wait;
  if (paid) { shop.ateAt = clock; run.score += KEBAB.points; }
  eat(KEBAB.relief);
  toast(`Kebab! Volant ťa zase počúva.${paid ? ` +${KEBAB.points} bodov` : ''}`, 5);
  digest('kn');
}

/**
 * Hide the current line and stop its recording.
 * @returns {void}
 */
function hush() { $('line').textContent = ''; run.lineEnd = 0; waiting = ''; clipId++; try { voice?.stop(); } catch { /* already over */ } voice = null; }

/**
 * Load and play a recorded line; the engine is quieter meanwhile. The text is shown only when the recording cannot be heard.
 * @param {string} clip
 * @param {string} text
 * @returns {Promise<void>}
 */
async function playClip(clip, text) {
  if (!sound || muted) { $('line').textContent = `„${text}“`; return; }
  const id = clipId, { ctx } = sound;
  try {
    if (!clips.has(clip)) {
      const res = await fetch(`hlasky/${clip}.m4a`);
      if (!res.ok) throw new Error(`${clip}: HTTP ${res.status}`);
      clips.set(clip, await ctx.decodeAudioData(await res.arrayBuffer()));
    }
    if (id !== clipId || muted || (mode !== 'play' && mode !== 'end')) return;
    const node = ctx.createBufferSource(), gain = ctx.createGain();
    node.buffer = clips.get(clip) || null; gain.gain.value = 1.4;
    node.connect(gain).connect(ctx.destination);
    node.onended = () => { if (voice === node) voice = null; };
    voice?.stop(); voice = node; node.start();
    run.lineEnd = clock + node.buffer.duration + 0.3;
  } catch (e) {
    console.warn('Hláška sa neprehrala', e);
    if (id === clipId && mode === 'play' && talking()) $('line').textContent = `„${text}“`;
  }
}

/**
 * Play the recording of a line, or show its text when there is no sound. The next random one comes 30 to 45 seconds
 * after a random one; a line about a hit or a kebab only keeps it a few seconds away.
 * @param {string} text
 * @param {string} clip name of the recording in hlasky/
 * @returns {void}
 */
function say(text, clip) {
  run.speakAt = saying === 'l' ? clock + 30 + Math.random() * 15 : Math.max(run.speakAt, clock + 6); run.lineEnd = clock + 4.5;
  $('line').textContent = '';
  clipId++;
  playClip(clip, text);
}

/**
 * Tell whether a line is being said; the next one must not interrupt it.
 * @returns {boolean}
 */
function talking() { return clock < run.lineEnd; }

/** Burps heard after an order; the word shows only when there is no sound. */
const NOISES = Array(12).fill('Grg!');
/** Lines said only in the historic centre. */
const CENTRE_LINES = ['Aká pešia zóna? Ja mám predsa štyri kolesá!'];
/** All lines by the prefix of their recordings. @type {Record<string, string[]>} */
const GROUPS = { l: LINES, k: KEBAB_LINES, p: WALKER_LINES, c: BIKE_LINES, s: SCOOTER_LINES, b: BEER_LINES, t: TOWER_LINES, g: STATE_POLICE_LINES, m: CITY_POLICE_LINES, n: NOISES };
/** Recordings said in the current round of each group, oldest first; kept in the browser so that a reload does not start over. @type {string[]} */
let said = [];
try { const old = JSON.parse(localStorage.getItem('bystrica-hlasky') || '[]'); if (Array.isArray(old)) said = old.filter(id => typeof id === 'string' && GROUPS[id[0]]?.[Number(id.slice(1))]); } catch { /* storage is optional */ }

/**
 * Tell whether the car is in the historic centre, which has the pedestrian zone.
 * @returns {boolean}
 */
function inCentre() { return ['square', 'old'].includes(district(car.x, car.z)); }

/**
 * Return the recordings of a group that fit the place.
 * @param {string} prefix
 * @returns {string[]}
 */
function fitting(prefix) { return GROUPS[prefix].map((_, i) => prefix + i).filter(id => inCentre() || !CENTRE_LINES.includes(GROUPS[prefix][Number(id.slice(1))])); }

/**
 * Say a line of a group, unless another one is being said. Every group goes in rounds: all its lines in random
 * order, then all again in a new random order. A new round does not start with the line that ended the last one.
 * @param {string} prefix
 * @returns {void}
 */
function sayFrom(prefix) {
  if (talking()) return;
  const fits = fitting(prefix);
  let left = fits.filter(id => !said.includes(id));
  if (!left.length) {
    const last = said.filter(id => id[0] === prefix).pop();
    said = said.filter(id => id[0] !== prefix);
    left = fits.length > 1 ? fits.filter(id => id !== last) : fits;
  }
  const id = left[Math.floor(Math.random() * left.length)];
  said.push(id); saying = prefix;
  try { localStorage.setItem('bystrica-hlasky', JSON.stringify(said)); } catch { /* storage is optional */ }
  say(GROUPS[prefix][Number(id.slice(1))], id);
}

/**
 * Say a line about what has just happened. During another line it waits for its end; a hit waits only for
 * a general line, so that hitting a whole group does not start a queue.
 * @param {string} prefix
 * @returns {void}
 */
function react(prefix) {
  if (!talking()) sayFrom(prefix);
  else if (saying === 'l' && !/[ngm]/.test(waiting)) waiting = prefix;
}

/**
 * Queue the sounds after an order; they wait for the end of the current line. Only police lines stay before them.
 * A burp alone (after a snack) joins the queue unless one is already in it.
 * @param {string} groups groups in the order of playing, such as 'nb' for a burp and then a beer line
 * @returns {void}
 */
function digest(groups) {
  if (groups !== 'n') waiting = waiting.replace(/[^gm]/g, '') + groups;
  else if (!waiting.includes('n')) waiting += 'n';
}

/**
 * Tell whether the player is still busy with a beer or a kebab: its line waits or is being said. The car stands meanwhile.
 * @returns {boolean}
 */
function dining() { return /[kb]/.test(waiting) || (/[kb]/.test(saying) && talking()); }

/**
 * Tell whether the car is next to the clock tower at the top of the main square.
 * @returns {boolean}
 */
function nearTower() { return !!world.tower && Math.hypot(world.tower.x - car.x, world.tower.z - car.z) < 30; }

/**
 * Say a random line.
 * @returns {void}
 */
function speak() { sayFrom('l'); }

/**
 * Take points for a wrecked car, repair it and let the game go on in place.
 * @returns {void}
 */
function wreck() {
  const lost = Math.min(run.score, WRECK);
  run.score -= lost; run.health = 100;
  toast(`Auto na šrot! −${lost} bodov`, 3);
}

/**
 * Damage the player's car after an impact; a hard one wrecks it at once.
 * @param {number} speed impact speed in m/s
 * @returns {void}
 */
function crash(speed) {
  if (speed < 3 || clock - run.hitAt < 0.5) return;
  run.hitAt = clock; run.health = Math.max(0, run.health - speed * 1.1);
  if (speed > HARD || run.health <= 0) wreck(); else toast('Ťuk!', 1, 0);
}

/**
 * Let go of all keys and the joystick.
 * @returns {void}
 */
function release() {
  keys.clear(); braking = false;
  letGo();
}

/**
 * Return the joystick to its centre.
 * @returns {void}
 */
function letGo() { Object.assign(stick, { id: -1, turn: 0, push: 0 }); /** @type {HTMLElement} */ (document.querySelector('.knob')).style.transform = ''; }

/**
 * Turn a finger offset into a joystick value from -1 to 1.
 * @param {number} offset in pixels
 * @param {number} slack part of the travel that is ignored
 * @param {number} full part of the travel that already gives the full value
 * @returns {number}
 */
function deflect(offset, slack, full) { return Math.sign(offset) * Math.max(0, Math.min(1, (Math.abs(offset) / TRAVEL - slack) / (full - slack))); }

/**
 * Connect the joystick. It stays in place: the knob stops at the edge when the finger goes further.
 * @returns {void}
 */
function bindStick() {
  const zone = $('stick'), base = /** @type {HTMLElement} */ (zone.firstElementChild), knob = /** @type {HTMLElement} */ (base.lastElementChild);
  /** @type {(e:PointerEvent)=>void} Update the joystick from the finger. */
  const move = e => {
    if (e.pointerId !== stick.id) return;
    const r = base.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = r.top + r.height / 2 - e.clientY, k = Math.min(1, TRAVEL / (Math.hypot(x, y) || 1));
    stick.turn = deflect(x, 0.16, 1); stick.push = y > 0 ? deflect(y, 0.15, 0.65) : deflect(y, 0.3, 0.8);
    knob.style.transform = `translate(${x * k}px,${-y * k}px)`;
  };
  zone.addEventListener('pointerdown', (/** @type {PointerEvent} */ e) => {
    e.preventDefault();
    if (stick.id !== -1) return;
    try { zone.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
    braking = false; stick.id = e.pointerId; move(e);
  });
  zone.addEventListener('pointermove', move);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(name, (/** @type {PointerEvent} */ e) => { if (e.pointerId === stick.id) letGo(); });
}

/**
 * Run an action when a button is pressed. A finger acts at once, so it works while another finger holds the joystick.
 * @param {string} id
 * @param {()=>void} action
 * @returns {void}
 */
function onPress(id, action) {
  $(id).addEventListener('pointerdown', (/** @type {PointerEvent} */ e) => { if (e.pointerType !== 'touch') return; e.preventDefault(); tapped = performance.now(); action(); });
  $(id).addEventListener('click', () => { if (performance.now() - tapped < 700) return; action(); $(id).blur(); });
}

/**
 * Handle the main button at a pub or kebab shop: brake while the car is still moving, order when it stands.
 * @returns {void}
 */
function serve() { if (Math.abs(car.v) > 3 && $('beer').textContent.startsWith('Zastav')) braking = true; else order(); }

/**
 * Remove keyboard hints from a label on touch screens.
 * @param {string} text
 * @returns {string}
 */
function label(text) { return TOUCH ? text.replace(/ \((E|R|F|medzerník)\)/, '') : text; }

/**
 * Put the car back on the road unless the police are chasing it or the player is having a beer or a kebab.
 * @returns {void}
 */
function unstick() { if (dining()) return; if (npcs.some(q => q.chase)) toast('Počas naháňačky nie!'); else toRoad(); }

/**
 * Tell whether moving one car to a new spot drives it into another car. Moving apart is always allowed, so touching cars can separate.
 * @param {{x:number,y:number,z:number,a:number}} c the moving car
 * @param {number} x new position
 * @param {number} z new position
 * @param {{x:number,y:number,z:number,a:number}} o the other car
 * @returns {boolean}
 */
function rams(c, x, z, o) {
  const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz);
  if (d > 4.6 || Math.abs(o.y - c.y) >= 2 || d >= Math.hypot(o.x - c.x, o.z - c.z)) return false;
  const cos = Math.abs(Math.cos(c.a - o.a)), sin = Math.abs(Math.sin(c.a - o.a)), long = 2.1 + 2.1 * cos + 0.9 * sin, wide = 0.9 + 0.9 * cos + 2.1 * sin;
  return [c.a, o.a].every(a => Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) < long && Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < wide);
}

/**
 * Exchange momentum between the player's car and another car. The player's car acts four times heavier, so it shoves the other one away
 * and keeps most of its speed. One such impact damages the car but never wrecks it outright.
 * @param {Shoved} n
 * @returns {void}
 */
function bump(n) {
  const d = Math.hypot(n.x - car.x, n.z - car.z) || 1, nx = (n.x - car.x) / d, nz = (n.z - car.z) / d, sx = Math.sin(car.a), cz = Math.cos(car.a);
  const vx = Math.sin(n.a) * n.v + (n.px || 0), vz = Math.cos(n.a) * n.v + (n.pz || 0);
  const speed = (sx * car.v - vx) * nx + (cz * car.v - vz) * nz;
  if (speed <= 0) return;
  n.px = vx + nx * speed * 0.96; n.pz = vz + nz * speed * 0.96; n.v = 0;
  car.v -= speed * 0.24 * (sx * nx + cz * nz);
  if (mode === 'play') crash(Math.min(HARD, speed * 0.35));
}

/**
 * Slow a shoved car down and turn its slide along any building in the way.
 * @param {Shoved} n
 * @param {number} dt
 * @returns {number} slide speed before this step in m/s
 */
function skid(n, dt) {
  const slide = Math.hypot(n.px || 0, n.pz || 0), keep = slide ? Math.max(0, 1 - 9 * dt / slide) : 0;
  const px = (n.px || 0) * keep, pz = (n.pz || 0) * keep;
  n.px = px; n.pz = pz;
  if (!slide) return 0;
  const free = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].find(r => {
    const c = Math.cos(r), s = Math.sin(r);
    return !world.blocked(n.x + (px * c + pz * s) / slide * 2.2, n.z + (pz * c - px * s) / slide * 2.2);
  });
  const c = free === undefined ? 0 : Math.cos(free), s = free === undefined ? 0 : Math.sin(free);
  n.px = px * c + pz * s; n.pz = pz * c - px * s;
  return slide;
}

/**
 * Pass an impact on when a car runs into another one that is not the player's. Traffic ignores cars still parked in their place.
 * @param {Shoved} n the moving car
 * @param {number} x its next position
 * @param {number} z its next position
 * @returns {boolean} whether it hit something and has to stay in place for this step
 */
function relay(n, x, z) {
  const skids = Math.hypot(n.px || 0, n.pz || 0) > 0.5;
  /** @type {Shoved[]} */
  const others = skids ? [...npcs, ...world.cars] : world.cars.filter(c => c.x !== c.homeX || c.z !== c.homeZ);
  const o = others.find(q => q !== n && rams(n, x, z, q));
  if (!o) return false;
  const d = Math.hypot(o.x - n.x, o.z - n.z) || 1, nx = (o.x - n.x) / d, nz = (o.z - n.z) / d;
  const vx = Math.sin(n.a) * n.v + (n.px || 0), vz = Math.cos(n.a) * n.v + (n.pz || 0), ox = Math.sin(o.a) * o.v + (o.px || 0), oz = Math.cos(o.a) * o.v + (o.pz || 0);
  const push = 0.6 * ((vx - ox) * nx + (vz - oz) * nz);
  if (push <= 0) return false;
  o.px = ox + nx * push; o.pz = oz + nz * push; o.v = 0;
  if (skids) { n.px = vx - nx * push; n.pz = vz - nz * push; n.v = 0; } else n.v *= 0.6;
  return true;
}

/**
 * Advance parked cars that were shoved.
 * @param {number} dt
 * @returns {void}
 */
function shoved(dt) {
  for (const c of world.cars) {
    if (!c.px && !c.pz) continue;
    skid(c, dt);
    const x = c.x + c.px * dt, z = c.z + c.pz * dt;
    if (rams(c, x, z, car)) bump(c);
    else if (!relay(c, x, z)) { c.x = x; c.z = z; }
    c.y += (world.surface(c.x, c.z, c.y) - c.y) * Math.min(1, dt * 14);
    world.moveParked(c);
  }
}

/** Points of the car body checked against walls: metres forward and to the side. */
const BODY = [[2, 0.8], [2, 0], [2, -0.8], [0, 0.8], [0, -0.8], [-2, 0.8], [-2, 0], [-2, -0.8]];

/**
 * Tell whether the player's car standing at a place would touch a building.
 * @param {number} x
 * @param {number} z
 * @param {number} a heading
 * @returns {boolean}
 */
function inWall(x, z, a) {
  const s = Math.sin(a), c = Math.cos(a);
  return BODY.some(([f, r]) => world.blocked(x + s * f + c * r, z + c * f - s * r));
}

/**
 * Move the player's car to the nearest free place when turning, a shove or a return to the road put it into a building.
 * @returns {void}
 */
function leaveWall() {
  if (!inWall(car.x, car.z, car.a)) return;
  for (let r = 0.1; r < 60; r += r < 2 ? 0.1 : 1) for (let i = 0; i < 24; i++) {
    const x = car.x + Math.sin(i * Math.PI / 12) * r, z = car.z + Math.cos(i * Math.PI / 12) * r;
    if (!inWall(x, z, car.a)) { car.x = x; car.z = z; return; }
  }
}

/**
 * Bounce the player's car off a building: throw it away from the wall and keep only the speed along the wall.
 * One such impact damages the car but never wrecks it outright.
 * @param {number} x blocked position
 * @param {number} z blocked position
 * @returns {void}
 */
function bounce(x, z) {
  const sx = Math.sin(car.a), cz = Math.cos(car.a), way = Math.sign(car.v) || 1;
  let nx = 0, nz = 0;
  for (let i = 0; i < 24; i++) {
    const s = Math.sin(i * Math.PI / 12), c = Math.cos(i * Math.PI / 12);
    for (const r of [1.2, 2.2, 3.2]) if (world.blocked(x + s * r, z + c * r)) { nx -= s; nz -= c; }
  }
  const l = Math.hypot(nx, nz);
  if (l > 0.01) { nx /= l; nz /= l; }
  if (l <= 0.01 || (sx * nx + cz * nz) * way > -0.1) { nx = -sx * way; nz = -cz * way; }
  const part = sx * nx + cz * nz, speed = Math.abs(car.v * part), kick = speed > 1.5 ? 1 + speed * 0.4 : 0;
  car.v *= 1 - part * part;
  car.px = nx * kick; car.pz = nz * kick;
  crash(Math.min(HARD, speed * 0.6));
}

/**
 * Advance the player's car.
 * @param {number} dt
 * @returns {void}
 */
function drive(dt) {
  /** @type {(...k:string[])=>boolean} Tell whether any listed key is held. */
  const on = (...k) => k.some(c => keys.has(c));
  const stop = clock < run.stopped || dining(), push = stick.push, hand = stop || braking || on('Space');
  if (braking && Math.abs(car.v) < 0.3 && push <= 0 && !on('KeyW', 'ArrowUp')) braking = false;
  held = push < 0 && Math.abs(car.v) < 0.3 ? held + dt : car.v < -0.3 && push < 0 ? 1 : 0;
  const gas = stop || braking ? 0 : on('KeyW', 'ArrowUp') ? 1 : Math.max(0, push), back = stop || braking ? 0 : on('KeyS', 'ArrowDown') ? 1 : Math.max(0, -push);
  const turn = (on('KeyA', 'ArrowLeft') ? 1 : 0) - (on('KeyD', 'ArrowRight') ? 1 : 0) || -Math.sign(stick.turn) * stick.turn ** 2 * (0.5 + 0.5 / (1 + (car.v / 9) ** 2));
  const drunk = tipsy(), max = 38;
  car.steer += (turn - car.steer) * Math.min(1, dt * (7 - drunk * 1.7) * (stick.turn ? 0.65 : 1));
  const sway = (Math.sin(clock * 0.9) + Math.sin(clock * 1.7 + 2)) * 0.09 * drunk ** 1.3 * Math.min(1, Math.abs(car.v) / 10);
  if (gas) car.v += (car.v < 0 ? 16 * gas : 8 * Math.max(0, gas - car.v / max)) * dt;
  if (back && car.v > 0) car.v = Math.max(push < 0 ? 0 : -1, car.v - (18 - drunk * 4) * back * dt);
  else if (back && car.v > -8 && (push >= 0 || held > 0.5)) car.v -= 6 * back * dt;
  const drag = (hand ? 20 - drunk * 4 : 2.5 * (1 - Math.max(gas, back))) + (Math.abs(car.v) > max ? 14 : 0);
  car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), drag * dt);
  const grip = (hand ? 1.5 : 1) / (1 + Math.abs(car.v) * 0.055);
  car.a += (car.steer + sway) * grip * Math.max(-1, Math.min(1, car.v / 6)) * 1.9 * dt;
  const sx = Math.sin(car.a), cz = Math.cos(car.a), slide = Math.hypot(car.px, car.pz), keep = slide ? Math.max(0, 1 - 12 * dt / slide) : 0;
  car.px *= keep; car.pz *= keep;
  const x = car.x + (sx * car.v + car.px) * dt, z = car.z + (cz * car.v + car.pz) * dt;
  const rammed = [...npcs, ...world.cars].find(n => rams(car, x, z, n));
  const t = world.t, edge = x < t.x0 + 25 || z < t.z0 + 25 || x > world.maxX - 25 || z > world.maxZ - 25;
  if (edge) { car.v *= -0.3; toast('Tu mapa končí. Krčmy sú na druhej strane.'); }
  else if (inWall(x, z, car.a)) bounce(x, z);
  else if (rammed) bump(rammed);
  else { car.x = x; car.z = z; }
  leaveWall();
  car.y += (world.surface(car.x, car.z, car.y) - car.y) * Math.min(1, dt * 14);
}

/**
 * Advance traffic and police cars.
 * @param {number} dt
 * @returns {void}
 */
function traffic(dt) {
  for (const n of npcs) {
    const dist = Math.hypot(n.x - car.x, n.z - car.z), N = world.nodes;
    if (dist > 750) { respawn(n); continue; }
    if (n.police && mode === 'play') {
      if (n.chase) {
        n.lost = dist > 170 ? n.lost + dt : 0;
        if (n.lost > 6) { n.chase = false; n.path = []; run.score += 100; toast('Hliadka ťa stratila. +100 bodov'); respawn(n); continue; }
        if (dist < 16 && !talking() && !waiting && clock - n.since > 2) {
          for (const o of npcs) Object.assign(o, { chase: false, path: [] });
          waiting = 'g'; run.praised++; run.stopped = clock + 20;
          respawn(n);
          toast('Zastavila ťa štátna polícia', 5, 2);
          continue;
        }
        // A patrol left behind cuts the player off: it comes from the front, ten times at most.
        if (dist > 60 && clock - n.since > 5 && n.tries < 10) { const tries = n.tries + 1; respawn(n, 60, 140, true); Object.assign(n, { chase: true, lost: 0, think: 0, since: clock - 2, tries }); continue; }
        if (clock > n.think) { n.think = clock + 1.2; n.path = world.route(n.to, world.nearest(car.x, car.z), 1).slice(1); }
      }
    }
    const direct = n.chase && dist < 28, a = N[n.from], b = N[n.to];
    let tx = b.x, tz = b.z;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (direct) { tx = car.x; tz = car.z; }
    else if (!n.chase && b.next.includes(n.from)) { const off = Math.min(2, b.width / 4); tx -= (b.z - a.z) / l * off; tz += (b.x - a.x) / l * off; }
    const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz), sx = Math.sin(n.a), cz = Math.cos(n.a);
    if (!direct && d < Math.max(2.5, n.v * 0.25)) {
      const options = b.next.filter(i => i !== n.from && (n.chase || !N[i].walk)), old = n.from;
      n.from = n.to;
      const next = n.chase && n.path.length ? n.path.shift() : options.length ? options[Math.floor(Math.random() * options.length)] : b.next[0] ?? old;
      n.to = /** @type {number} */ (next);
    }
    let bend = Math.atan2(dx, dz) - n.a;
    bend = Math.atan2(Math.sin(bend), Math.cos(bend));
    const old = n.a;
    n.a += Math.max(-1, Math.min(1, bend * 2)) * Math.min(1, 0.3 + n.v / 5) * 3 * dt;
    let want = (n.chase ? 45 : b.width >= 8 ? 13 : 8) * Math.max(0.25, 1 - Math.abs(bend));
    if (direct) want = Math.min(want, Math.max(0, dist - 6) * 1.5 + Math.abs(car.v));
    if (!n.chase) for (const o of [car, ...npcs]) {
      if (o === n) continue;
      const ox = o.x - n.x, oz = o.z - n.z, f = ox * sx + oz * cz;
      if (f > 0 && f < 5 + n.v && Math.abs(ox * cz - oz * sx) < 1.7 && (o === car || Math.cos(o.a - n.a) > 0)) want = Math.min(want, Math.max(0, f - 6));
    }
    n.v += Math.max(-14 * dt, Math.min(5 * dt, want - n.v));
    if (skid(n, dt) > 0.5) { n.a = old; n.v = 0; }
    const x = n.x + (Math.sin(n.a) * n.v + (n.px || 0)) * dt, z = n.z + (Math.cos(n.a) * n.v + (n.pz || 0)) * dt;
    if (rams(n, x, z, car)) { n.a = old; bump(n); }
    else if (!relay(n, x, z)) { n.x = x; n.z = z; }
    n.y += (world.surface(n.x, n.z, n.y) - n.y) * Math.min(1, dt * 14);
    place(n.mesh, n);
    if (n.police) for (const s of ['l', 'r']) { const m = n.mesh.getObjectByName(s); if (m) m.visible = !n.chase || calm || (Math.floor(clock * 6) % 2 === 0) === (s === 'l'); }
  }
}

/**
 * Build a pedestrian, cyclist or scooter rider facing +z and add it to the scene.
 * @param {number} seed
 * @param {Walker['ride']} ride
 * @returns {THREE.Mesh}
 */
function makeWalker(seed, ride) {
  const mesh = ride === 'bike' ? makeCyclist(seed) : ride === 'scooter' ? makeScooter(seed) : makePedestrian(seed);
  scene.add(mesh);
  return mesh;
}

/**
 * Put a walker near the player: pedestrians prefer the pedestrian zone, cyclists and scooters use roads and the zone.
 * @param {Walker} w
 * @returns {void}
 */
function placeWalker(w) {
  const N = world.nodes;
  /** @type {(walk:boolean)=>number[]} List node ids at a suitable distance. */
  const near = walk => N.flatMap((n, i) => {
    const d = Math.abs(n.x - car.x) + Math.abs(n.z - car.z);
    return d > 45 && d < 330 && n.walk === walk && n.next.length && n.width >= 5 ? [i] : [];
  });
  let list = near(!w.ride || Math.random() < 0.4);
  if (!list.length) list = near(false);
  w.down = 0; detail(w.mesh, false); w.mesh.visible = list.length > 0;
  if (!list.length) { w.x = 1e6; return; }
  w.from = list[Math.floor(Math.random() * list.length)];
  w.to = N[w.from].next[Math.floor(Math.random() * N[w.from].next.length)];
  const a = N[w.from], b = N[w.to], t = Math.random();
  w.side = (Math.random() < 0.5 ? -1 : 1) * (a.walk ? Math.random() * 2.5 : w.ride ? a.width / 2 - 0.8 : a.width / 2 + 0.8);
  w.a = Math.atan2(b.x - a.x, b.z - a.z);
  w.x = a.x + (b.x - a.x) * t + Math.cos(w.a) * w.side; w.z = a.z + (b.z - a.z) * t - Math.sin(w.a) * w.side; w.y = world.surface(w.x, w.z, a.y + 1);
}

/**
 * Throw a walker off the car. The car hits the legs, so the upper body tips back towards it; bikes and scooters fall on their side.
 * @param {Walker} w
 * @returns {void}
 */
function launch(w) {
  const v = Math.abs(car.v), way = Math.sign(car.v) || 1, dx = Math.sin(car.a) * way, dz = Math.cos(car.a) * way, fx = Math.sin(w.a), fz = Math.cos(w.a);
  const drift = (Math.random() - 0.5) * v * 0.16, vy = 1.2 + v * 0.12;
  const axis = w.ride ? new THREE.Vector3(fx, 0, fz).multiplyScalar(Math.sign(fz * dx - fx * dz) || 1) : new THREE.Vector3(-dz, 0, dx);
  const drop = CENTRE - (w.ride ? LYING.ride : LYING.walk);
  w.fall = { axis, tilt: Math.PI * (!w.ride && v > 17 ? 1.5 : 0.5), air: (vy + Math.sqrt(vy * vy + 2 * GRAVITY * drop)) / GRAVITY, spin: (Math.random() - 0.5) * Math.min(5, v * 0.25), landed: false };
  Object.assign(w, { down: 0.001, vx: dx * v * 0.9 + dz * drift, vz: dz * v * 0.9 - dx * drift, vy, y: w.y + CENTRE });
}

/**
 * Move a thrown walker: a free fall of the body's centre, then sliding to a stop on the ground. Walls stop the flight.
 * @param {Walker} w
 * @param {number} dt
 * @returns {void}
 */
function tumble(w, dt) {
  const fall = w.fall;
  if (!fall) return;
  w.down += dt;
  const nx = w.x + w.vx * dt, nz = w.z + w.vz * dt;
  if (world.blocked(nx, nz) && !world.blocked(w.x, w.z)) { w.vx *= -0.1; w.vz *= -0.1; fall.spin *= 0.3; } else { w.x = nx; w.z = nz; }
  const part = Math.min(1, w.down / fall.air), angle = fall.tilt * (fall.landed ? 1 : part * (1.5 - 0.5 * part * part));
  const flat = w.ride ? LYING.ride : LYING.walk, floor = world.surface(w.x, w.z, w.y) + flat + (CENTRE - flat) * Math.abs(Math.cos(angle));
  if (fall.landed && w.y - floor < 0.4) {
    const speed = Math.hypot(w.vx, w.vz), left = speed > 0 ? Math.max(0, speed - FRICTION * dt) / speed : 0;
    w.vx *= left; w.vz *= left; w.vy = 0; w.y = floor; fall.spin *= Math.max(0, 1 - dt * 4);
  } else {
    w.vy -= GRAVITY * dt; w.y += w.vy * dt;
    if (w.y <= floor && w.vy <= 0) {
      w.y = floor;
      if (part > 0.9) { if (!fall.landed) { w.vx *= 0.7; w.vz *= 0.7; } fall.landed = true; w.vy = 0; }
    }
  }
  w.a += fall.spin * dt; fall.axis.applyAxisAngle(UP, fall.spin * dt);
  w.mesh.quaternion.setFromAxisAngle(fall.axis, angle).multiply(new THREE.Quaternion().setFromAxisAngle(UP, w.a));
  w.mesh.position.set(0, -CENTRE, 0).applyQuaternion(w.mesh.quaternion); w.mesh.position.x += w.x; w.mesh.position.y += w.y; w.mesh.position.z += w.z;
  if (w.ride === 'bike') roll(w.mesh, 5 * Math.exp(-w.down) * dt, false);
  else if (!w.ride && !fall.landed) stride(w.mesh, 0.6 * dt, true, dt * 0.5);
}

/**
 * Tell whether the game is still in the part watched by the city police.
 * @returns {boolean}
 */
function cityStage() { return pubs.some(p => p.name === CITY_LAST && !p.done); }

/**
 * Let the city police stop the car and say their line at once; a line being said is cut off.
 * @returns {void}
 */
function cityStop() { run.caught++; hush(); waiting = 'm'; run.stopped = clock + 20; run.cityAt = clock + CITY_PAUSE; }

/**
 * Measure how many metres of the route are left from the car's position to the next pub.
 * @returns {number}
 */
function wayLeft() {
  const way = route.map(id => world.nodes[id]), off = way.map(n => Math.hypot(n.x - car.x, n.z - car.z)), i = off.indexOf(Math.min(...off));
  return way.slice(i + 1).reduce((sum, n, k) => sum + Math.hypot(n.x - way[i + k].x, n.z - way[i + k].z), off[i]);
}

/**
 * Choose the places for stops when the way to the next pub begins.
 * @returns {void}
 */
function planStops() {
  if (!goal || run.leg === goal.name || route[route.length - 1] !== goal.node) return;
  run.leg = goal.name; run.way = wayLeft();
  run.places = (CITY_STOPS[goal.name] || []).map(([a, b]) => run.way * (a + Math.random() * (b - a)));
}

/**
 * Tell whether a hit at the car's position means a stop by the city police: the first hit of the game does, later
 * ones when the car has passed the next chosen place. Only the first one and those in the last third of the way,
 * at least 100 m, cut off a line that is being said. If some of their lines were not said by then, one more hit
 * after their last pub means a stop too.
 * @returns {boolean}
 */
function cityHit() {
  if (clock < run.cityAt) return false;
  if (!cityStage()) {
    if (run.late || run.caught >= CITY_POLICE_LINES.length || talking() || waiting) return false;
    run.late = true;
    return true;
  }
  if (!run.caught) return true;
  const left = wayLeft();
  if (!run.places.length || run.leg !== goal?.name || left > run.places[0]) return false;
  if ((talking() || waiting) && left > Math.max(run.way / 3, 100)) return false;
  run.places.shift();
  return true;
}

/**
 * Score a hit and launch the walker. Until the last pub of the city police a hit can mean a stop by them;
 * after it a cyclist outside the centre brings the state police, who only want to praise.
 * @param {Walker} w
 * @returns {void}
 */
function knock(w) {
  const s = Math.sin(car.a), k = Math.cos(car.a), v = car.v, points = w.ride === 'bike' ? CYCLIST : w.ride === 'scooter' ? SCOOTER : PEDESTRIAN;
  launch(w);
  run.hits++; run.score += points; car.v *= 0.92;
  const moving = clock > run.stopped, stop = cityHit(), note = stop ? '\nZastavila ťa mestská polícia' : '';
  if (stop) cityStop();
  else react(w.ride === 'bike' ? 'c' : w.ride === 'scooter' ? 's' : 'p');
  if (w.ride === 'bike') {
    toast(`Cyklista +${points} bodov${note}`, stop ? 5 : 3.5, stop ? 2 : 1);
    if (stop || cityStage() || inCentre() || npcs.some(n => n.chase)) return;
    if (run.praised >= STATE_POLICE_LINES.length && Math.random() >= STATE_POLICE) return;
    const cops = npcs.filter(n => n.police).sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z)).slice(0, 2);
    for (const n of cops) {
      if (Math.hypot(n.x - car.x, n.z - car.z) > 90) respawn(n, 30, 90);
      Object.assign(n, { chase: true, lost: 0, think: 0, since: clock, tries: 0 });
    }
    return;
  }
  if (moving) toast(`${w.ride ? 'Kolobežkár' : 'Chodec'} +${points} bodov${note}`, stop ? 5 : w.ride ? 2 : 1.2, stop ? 2 : 1);
}

/**
 * Advance pedestrians, cyclists and scooter riders, including the ones thrown by the car.
 * @param {number} dt
 * @returns {void}
 */
function walk(dt) {
  const s = Math.sin(car.a), k = Math.cos(car.a), N = world.nodes;
  for (const w of people) {
    const dx = w.x - car.x, dz = w.z - car.z, dist = Math.hypot(dx, dz);
    if (w.down) {
      tumble(w, dt);
      if (w.down > 6 && dist > 30) placeWalker(w);
      continue;
    }
    if (dist > 380) { if (Math.random() < dt) placeWalker(w); continue; }
    const f = dx * s + dz * k, side = dx * k - dz * s;
    if (mode === 'play' && Math.abs(car.v) > 3 && Math.abs(f) < 2.5 && Math.abs(side) < 1.25 && Math.abs(w.y - car.y) < 2) { knock(w); continue; }
    const a = N[w.from], b = N[w.to], h = Math.atan2(b.x - a.x, b.z - a.z);
    const tx = b.x + Math.cos(h) * w.side - w.x, tz = b.z - Math.sin(h) * w.side - w.z;
    let speed = w.ride === 'bike' ? 5 : w.ride ? 6.2 : 1.4, scared = false, aim = Math.atan2(tx, tz);
    if (Math.hypot(tx, tz) < (w.ride ? 1.8 : 0.8)) {
      const options = b.next.filter(i => i !== w.from && (w.ride || N[i].walk === b.walk)), old = w.from;
      w.from = w.to; w.to = options.length ? options[Math.floor(Math.random() * options.length)] : old;
    }
    if (!w.ride && Math.abs(car.v) > 5 && f * Math.sign(car.v) > 0 && dist < 11 && Math.abs(side) < 3) { aim = car.a + Math.PI / 2 * (side < 0 ? -1 : 1); speed = 2.6; scared = true; }
    let bend = aim - w.a; bend = Math.atan2(Math.sin(bend), Math.cos(bend));
    w.a += bend * Math.min(1, dt * 7);
    const nx = w.x + Math.sin(w.a) * speed * dt, nz = w.z + Math.cos(w.a) * speed * dt;
    w.x = nx; w.z = nz; w.y = world.surface(nx, nz, w.y);
    const close = dist < DETAIL;
    detail(w.mesh, close);
    w.mesh.position.set(w.x, w.y, w.z);
    if (close && w.ride) {
      const fx = Math.sin(w.a) * 0.55, fz = Math.cos(w.a) * 0.55, rise = world.surface(nx + fx, nz + fz, w.y) - world.surface(nx - fx, nz - fz, w.y);
      if (w.ride === 'bike') roll(w.mesh, speed * dt); else glide(w.mesh, speed * dt);
      w.mesh.rotation.set(-Math.max(-0.4, Math.min(0.4, Math.atan2(rise, 1.1))), w.a, leanInto(w.mesh, bend, dt));
    } else {
      if (close) w.mesh.position.y += stride(w.mesh, speed * dt, scared, dt);
      w.mesh.rotation.set(0, w.a, 0);
    }
  }
}

/**
 * Return how far the drawn ground lies below the drivable surface: roads are drawn raised, paths a little less, squares and grass are not.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
function kerb(x, z) { const r = world.road(x, z); return !r ? 0.22 : r.s.drive || r.s.bridge ? 0 : 0.06; }

/**
 * Pose a car mesh on the road, following the slope.
 * @param {THREE.Group} mesh
 * @param {{x:number,y:number,z:number,a:number}} c
 * @returns {void}
 */
function place(mesh, c) {
  const s = Math.sin(c.a), k = Math.cos(c.a), f = world.surface(c.x + s * 1.6, c.z + k * 1.6, c.y), b = world.surface(c.x - s * 1.6, c.z - k * 1.6, c.y);
  const low = kerb(c.x, c.z), was = mesh.userData.low ?? low;
  mesh.userData.low = was + (low - was) * 0.2;
  mesh.position.set(c.x, c.y - mesh.userData.low, c.z);
  mesh.rotation.set(-Math.max(-0.4, Math.min(0.4, Math.atan2(f - b, 3.2))), c.a, 0, 'YXZ');
}

/**
 * Position the camera and the sun for the current mode.
 * @param {number} dt
 * @returns {void}
 */
function look(dt) {
  if (mode === 'intro' || mode === 'load') {
    const a = calm ? 2.4 : 2.4 + clock * 0.03, y = world.ground(0, 0);
    camera.position.set(Math.sin(a) * 260, y + 120, Math.cos(a) * 260); camera.lookAt(0, y + 10, 0);
  } else {
    const s = Math.sin(car.a), k = Math.cos(car.a), drunk = calm ? 0 : tipsy();
    let back = 8.5;
    while (back > 3 && world.blocked(car.x - s * back, car.z - k * back)) back -= 0.8;
    const want = new THREE.Vector3(car.x - s * back, Math.max(car.y + 3.6, world.ground(car.x - s * back, car.z - k * back) + 1.5), car.z - k * back);
    if (camera.position.distanceTo(want) > 40) camera.position.copy(want); else camera.position.lerp(want, Math.min(1, dt * 7));
    camera.lookAt(car.x + s * 5, car.y + 1.4, car.z + k * 5);
    camera.rotateZ(Math.sin(clock * 0.8) * 0.03 * drunk);
  }
  sun.target.position.set(car.x, car.y, car.z);
  sun.position.set(car.x - 150, car.y + 170, car.z + 110);
}

/**
 * Draw the rotating minimap in units of 360 per side, whatever the size of the canvas.
 * @returns {void}
 */
function minimap() {
  const g = $('mini').getContext('2d'), k = 0.75, t = world.t;
  g.setTransform(g.canvas.width / 360, 0, 0, g.canvas.height / 360, 0, 0);
  g.save(); g.fillStyle = '#a9c48a'; g.fillRect(0, 0, 360, 360);
  g.translate(180, 220); g.rotate(car.a - Math.PI); g.scale(k, k); g.translate(-car.x, -car.z);
  g.drawImage(atlas, t.x0, t.z0, world.maxX - t.x0, world.maxZ - t.z0);
  g.strokeStyle = '#b5281f'; g.lineWidth = 9; g.beginPath();
  for (const id of route) g.lineTo(world.nodes[id].x, world.nodes[id].z);
  g.stroke();
  /** @type {(x:number,z:number,r:number,c:string)=>void} Draw a dot, clamped to the minimap edge. */
  const dot = (x, z, r, c) => {
    const d = Math.hypot(x - car.x, z - car.z), f = Math.min(1, 185 / (d || 1));
    g.fillStyle = c; g.beginPath(); g.arc(car.x + (x - car.x) * f, car.z + (z - car.z) * f, r, 0, 7); g.fill();
  };
  for (const n of npcs) if (n.police && (n.chase || Math.hypot(n.x - car.x, n.z - car.z) < 185)) dot(n.x, n.z, 12, '#2457ff');
  const far = kebabs.map(q => Math.hypot(q.x - car.x, q.z - car.z)), closest = Math.min(...far);
  kebabs.forEach((q, i) => { if (far[i] < 185 || far[i] === closest) dot(q.x, q.z, 13, '#1f9d4d'); });
  g.restore();
  g.fillStyle = '#4a0f12'; g.beginPath(); g.moveTo(180, 202); g.lineTo(193, 235); g.lineTo(180, 227); g.lineTo(167, 235); g.fill();
}

/**
 * Return the scale and offset that fit the city into the big map.
 * @returns {{k:number,x:number,y:number}}
 */
function mapFit() {
  const c = $('mapc'), w = world.maxX - world.t.x0, h = world.maxZ - world.t.z0, k = Math.min(c.width / w, c.height / h);
  return { k, x: (c.width - w * k) / 2 - world.t.x0 * k, y: (c.height - h * k) / 2 - world.t.z0 * k };
}

/**
 * Open or close the full-screen map and draw it.
 * @param {boolean} open
 * @returns {void}
 */
function showMap(open) {
  if (mode !== 'play') return;
  mapOpen = open; $('map').hidden = !open; release(); if (open) hush();
  if (!open) return;
  if (sound) sound.gain.gain.value = 0;
  const c = $('mapc'), r = Math.min(2, devicePixelRatio);
  c.width = innerWidth * r; c.height = innerHeight * r;
  const g = c.getContext('2d'), f = mapFit(), t = world.t;
  g.drawImage(atlas, f.x + t.x0 * f.k, f.y + t.z0 * f.k, (world.maxX - t.x0) * f.k, (world.maxZ - t.z0) * f.k);
  g.font = `${13 * r}px "Nunito Sans", sans-serif`; g.textBaseline = 'middle'; g.lineWidth = 4 * r; g.strokeStyle = '#fff8ea';
  /** @type {number[][]} */
  const used = [];
  /** @type {(text:string,x:number,y:number,w:number,color:string)=>void} Write a name right or left of a dot, nudged up or down where space is taken. */
  const label = (text, x, y, w, color) => {
    for (const dy of [0, -13, 13, -26, 26]) for (const left of [x + 12 * r, x - w - 12 * r]) {
      const top = y + dy * r;
      if (used.some(u => left < u[0] + u[2] && left + w > u[0] && Math.abs(top - u[1]) < 14 * r)) continue;
      used.push([left, top, w]);
      g.strokeText(text, left, top); g.fillStyle = color; g.fillText(text, left, top);
      return;
    }
  };
  const ex = -712 * f.k + f.x, ey = 607 * f.k + f.y;
  g.textAlign = 'right'; g.fillStyle = '#1f4e8c'; g.fillRect(ex - 5 * r, ey - 5 * r, 10 * r, 10 * r); g.strokeText('Europa SC (štart)', ex - 10 * r, ey); g.fillText('Europa SC (štart)', ex - 10 * r, ey); used.push([ex - 10 * r - g.measureText('Europa SC (štart)').width, ey, g.measureText('Europa SC (štart)').width + 16 * r]);
  g.textAlign = 'left';
  for (const p of [...pubs].sort((a, b) => Number(b === goal) - Number(a === goal))) {
    const x = p.x * f.k + f.x, y = p.z * f.k + f.y, w = g.measureText(p.name).width;
    g.fillStyle = p.done ? '#8a8378' : p === goal ? '#b5281f' : '#e0761c';
    g.beginPath(); g.arc(x, y, (p === goal ? 9 : 6) * r, 0, 7); g.stroke(); g.fill();
    label(p.name, x, y, w, '#4a0f12');
  }
  for (const q of kebabs) {
    const x = q.x * f.k + f.x, y = q.z * f.k + f.y, w = g.measureText(q.name).width;
    g.fillStyle = '#1f7a3d'; g.beginPath(); g.arc(x, y, 5 * r, 0, 7); g.stroke(); g.fill();
    label(q.name, x, y, w, '#1f7a3d');
  }
  g.fillStyle = '#fff8ea'; g.fillText('Zelená: kebab', 16 * r, 24 * r); g.fillText('Červená a oranžová: krčma', 16 * r, 44 * r); g.fillText('Modrá: ty', 16 * r, 64 * r);
  g.fillStyle = '#2457ff'; g.beginPath(); g.arc(car.x * f.k + f.x, car.z * f.k + f.y, 8 * r, 0, 7); g.stroke(); g.fill();
}

/**
 * Find the route from the car to a node. Off the road the closest road can be a one-way street leading away,
 * so the best of several roads around is taken, counting the way to them double.
 * @param {number} to
 * @returns {number[]}
 */
function wayTo(to) {
  const own = world.nearest(car.x, car.z);
  if (world.road(car.x, car.z, 2)?.s.drive) return world.route(own, to);
  const from = [own];
  for (let k = 0; k < 8; k++) {
    const id = world.nearest(car.x + Math.sin(k * Math.PI / 4) * 70, car.z + Math.cos(k * Math.PI / 4) * 70), n = world.nodes[id];
    if (!from.includes(id) && Math.hypot(n.x - car.x, n.z - car.z) < 130) from.push(id);
  }
  let best = /** @type {number[]} */ ([]), least = Infinity;
  for (const id of from) {
    const path = world.route(id, to), n = world.nodes[id];
    let cost = Math.hypot(n.x - car.x, n.z - car.z) * 2;
    for (let i = 1; i < path.length; i++) cost += Math.hypot(world.nodes[path[i]].x - world.nodes[path[i - 1]].x, world.nodes[path[i]].z - world.nodes[path[i - 1]].z);
    if (path.length && cost < least) { least = cost; best = path; }
  }
  return best;
}

/**
 * Refresh text values, route and the order panel.
 * @returns {void}
 */
function hud() {
  if (goal && clock > run.routeAt) { run.routeAt = clock + 1.5; route = wayTo(goal.node); }
  const under = world.road(car.x, car.z, 2);
  if (!under) $('street').textContent = 'Mimo cesty'; else if (under.s.name) $('street').textContent = under.s.name;
  if (goal) { const d = Math.hypot(goal.x - car.x, goal.z - car.z); $('dist').textContent = d < 12.5 ? 'Si na mieste' : d < 1000 ? `${Math.round(d / 10) * 10} m vzdušnou čiarou` : `${(d / 1000).toFixed(1).replace('.', ',')} km vzdušnou čiarou`; }
  $('speed').textContent = Math.round(Math.abs(car.v) * 3.6);
  $('prom').textContent = run.prom.toFixed(2).replace('.', ',');
  $('count').textContent = `${pubs.filter(p => p.done).length}/${GOAL}`;
  $('score').textContent = run.score;
  const pub = pubHere(), food = kebabHere(), wait = obstacle();
  for (const k of kebabs) if (k.eaten && Math.hypot(car.x - k.x, car.z - k.z) > 30) k.eaten = 0;
  $('bar').hidden = !pub && !food;
  $('snacks').hidden = !pub || Math.abs(car.v) > 3;
  $('beers').textContent = run.beers;
  if (food) { $('barname').textContent = food.name; $('beer').textContent = label(Math.abs(car.v) > 3 ? 'Zastav (medzerník)' : food.eaten >= KEBAB.most ? 'Si plný!' : 'Dať si kebab (E)'); }
  if (goal) /** @type {THREE.MeshBasicMaterial} */ (goal.beam.material).opacity = Math.min(0.45, Math.max(0, Math.hypot(goal.x - camera.position.x, goal.z - camera.position.z) - 12) / 60);
  if (pub && !food) { $('barname').textContent = pub.name; $('beer').textContent = label(wait || (pub.done && run.prom + BEER > DRUNK ? 'Pivo ti už nenaleje' : pub.done ? 'Dať si ďalšie (E)' : 'Dať si pivo (E)')); }
}

/**
 * Start or update the engine sound.
 * @returns {void}
 */
function engine() {
  if (!sound) return;
  sound.osc.frequency.value = 62 + (Math.abs(car.v) % 11) * 5 + Math.abs(car.v) * 1.5;
  sound.gain.gain.value = muted ? 0 : (0.12 + Math.abs(car.v) * 0.004) * (voice ? 0.35 : 1);
}

/**
 * Simulate one time step.
 * @param {number} dt
 * @returns {void}
 */
function tick(dt) {
  clock += dt;
  if (mode === 'play' && !mapOpen) {
    run.time += dt;
    if (Math.abs(car.v) > 2) { run.prom = Math.max(0, run.prom - SOBERING * dt); run.fed = Math.max(0, run.fed - HUNGER * dt); }
    if (goal === pubs[pubs.length - 1] && !pubHere() && run.prom > LAST_LEG.to) run.prom = Math.max(LAST_LEG.to, run.prom - LAST_LEG.rate * Math.abs(car.v) * dt);
    drive(dt);
    if (mode === 'play') { traffic(dt); shoved(dt); walk(dt); }
    if (mode === 'play') { hud(); engine(); }
    if (mode === 'play') planStops();
    if (!talking()) {
      $('line').textContent = '';
      if (mode === 'play' && waiting) { const next = waiting[0]; waiting = waiting.slice(1); sayFrom(next); }
      else if (mode === 'play' && !run.tower && nearTower()) { run.tower = true; sayFrom('t'); }
      else if (mode === 'play' && clock > run.speakAt) { if (pubHere() || kebabHere()) run.speakAt = clock + 3; else speak(); }
    }
    // The police let the car go when they have said their line.
    if (clock < run.stopped && !/[gm]/.test(waiting) && !(/[gm]/.test(saying) && talking())) run.stopped = clock;
  } else if (mode === 'intro') traffic(dt);
  else if (mode === 'end' && !talking()) {
    $('line').textContent = '';
    if (waiting) { const next = waiting[0]; waiting = waiting.slice(1); sayFrom(next); }
  }
  if (clock > run.toast) $('toast').textContent = '';
}

/** How much the speed over 50 km/h clears the drunken blur, 0 to 1; it changes gradually. */
let sharp = 0;

/**
 * Render the current frame, with the drunk effect when needed.
 * @param {number} dt
 * @returns {void}
 */
function draw(dt) {
  place(car.mesh, car); moveHero(car.mesh, car.v, car.steer, dt); look(dt);
  const stopped = mode === 'play' && clock < run.stopped, state = waiting.includes('g') || saying === 'g' && !waiting.includes('m');
  cityPolice.visible = stopped && !state; statePolice.visible = stopped && state;
  if (stopped) {
    const s = Math.sin(car.a), k = Math.cos(car.a), x = car.x + s * 7 + k * 1.5, z = car.z + k * 7 - s * 1.5;
    place(state ? statePolice : cityPolice, { x, z, y: world.surface(x, z, car.y), a: car.a });
  }
  if (mode === 'play' || mode === 'guide') minimap();
  sharp += ((Math.abs(car.v) * 3.6 > 50 ? 1 : 0) - sharp) * Math.min(1, dt * 2.5);
  const k = mode === 'intro' ? 0 : tipsy() / 1.6 * (calm ? 0.3 : 1) * (1 - 0.6 * sharp);
  if (k > 0.04) {
    blur.uniforms.k.value = k; blur.uniforms.t.value = clock;
    renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(post, camera);
  } else renderer.render(scene, camera);
}

/**
 * Animation loop callback.
 * @param {number} now
 * @returns {void}
 */
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  tick(dt); draw(dt);
}

/**
 * Match the drawing buffers to the window.
 * @returns {void}
 */
function resize() {
  const r = Math.min(devicePixelRatio, matchMedia('(pointer:coarse)').matches ? 1.25 : 1.75);
  renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false);
  target.setSize(innerWidth * r, innerHeight * r);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (mapOpen) showMap(true);
}

/** Whether the popup with the rules and controls was closed since the page was loaded. */
let guided = false;

/**
 * Start or resume play from a user gesture; the first start shows the guide.
 * @returns {void}
 */
function play() {
  if (!sound) try {
    const ctx = new AudioContext(), osc = ctx.createOscillator(), gain = ctx.createGain(), low = ctx.createBiquadFilter();
    osc.type = 'triangle'; low.frequency.value = 520; gain.gain.value = 0;
    osc.connect(low).connect(gain).connect(ctx.destination); osc.start();
    sound = { ctx, osc, gain };
  } catch { /* the game works without sound */ }
  sound?.ctx.resume();
  if (TOUCH && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => { /* not every phone allows it */ });
  if (guided) setMode('play'); else showGuide();
}

/**
 * Freeze the game and show the rules and controls in one big popup.
 * @returns {void}
 */
function showGuide() { setMode('guide'); hud(); $('guide').scrollTop = 0; $('guidego').focus({ preventScroll: true }); }

/**
 * Close the guide, do not show it again until the page is reloaded, and let the game run.
 * @returns {void}
 */
function endGuide() {
  if (mode !== 'guide') return;
  guided = true;
  setMode('play');
}

/**
 * Connect keyboard, pointer and touch controls.
 * @returns {void}
 */
function controls() {
  addEventListener('keydown', e => {
    if (mode === 'guide') { if (e.code === 'Escape' && !e.repeat) endGuide(); return; }
    if (e.code === 'Escape' && !e.repeat) { if (mapOpen) showMap(false); else if (mode === 'play') setMode('pause'); else if (mode === 'pause') play(); return; }
    if (mode !== 'play') return;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (!mapOpen) keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE') order();
    if (e.code === 'KeyR' || e.code === 'KeyF') snack(e.code);
    if (e.code === 'KeyM') showMap(!mapOpen);
    if (e.code === 'KeyT') { muted = !muted; if (muted) hush(); toast(muted ? 'Zvuk vypnutý' : 'Zvuk zapnutý', 1, 2); }
    if (e.code === 'KeyH' && !mapOpen) unstick();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', release);
  addEventListener('pointerdown', () => { if (sound && sound.ctx.state !== 'running') sound.ctx.resume().catch(() => {}); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') { showMap(false); setMode('pause'); } });
  addEventListener('resize', resize);
  bindStick();
  for (const id of ['chips', 'cheese']) $(id).textContent = label($(id).textContent);
  onPress('chips', () => snack('KeyR')); onPress('cheese', () => snack('KeyF')); onPress('beer', serve);
  onPress('unstick', unstick); onPress('pause', () => setMode('pause')); onPress('mini', () => showMap(true)); onPress('mapx', () => showMap(false));
  $('start').addEventListener('click', play);
  $('how').addEventListener('click', () => { guided = false; play(); });
  $('guidego').addEventListener('click', endGuide);
  $('again').addEventListener('click', () => { hush(); reset(); play(); });
}

/**
 * Load the data, build the city and show the intro.
 * @param {any} saved state from a previous version of the page
 * @returns {Promise<void>}
 */
async function boot(saved) {
  try {
    const data = await download();
    world = new World(data, scene);
    await step('Tvarujem kopce…', 50); world.buildTerrain();
    await step('Kladiem cesty…', 58); world.buildRoads();
    await step('Staviam domy…', 70); world.buildBuildings(); world.finish();
    await step('Sadím stromy…', 85);
    world.parkCars([START, ...[...data.pubs, ...data.kebabs].map(([x, z]) => world.nodes[world.nearest(x, z)])]);
    world.buildTrees();
    await step('Čapujem pivo…', 94); drawAtlas(data);
    await document.fonts.load('46px "Titan One"', 'Aáäčďéíĺľňóôŕšťúýž').catch(() => []);
    makePubs(data.pubs); makeKebabs(data.kebabs); makeSign('EUROPA SC', -660, 560, 36);
    const paints = [0xf4f4f0, 0x2f5d8c, 0x8b8f94, 0x2c2c30, 0x9b2335, 0x4d7a51, 0xd9a72b];
    npcs = Array.from({ length: 44 }, (_, i) => ({ mesh: makeCar(i < 5 ? 0xf4f4f0 : paints[Math.floor(hash(i) * paints.length)], i < 5), x: 0, y: 0, z: 0, a: 0, v: 0, from: 0, to: 0, police: i < 5, chase: false, since: 0, tries: 0, path: [], think: 0, lost: 0 }));
    people = Array.from({ length: CYCLISTS + SCOOTERS + PEDESTRIANS }, (_, i) => {
      /** @type {Walker['ride']} */ const ride = i < CYCLISTS ? 'bike' : i < CYCLISTS + SCOOTERS ? 'scooter' : '';
      return { mesh: makeWalker(i, ride), x: 0, y: 0, z: 0, a: 0, from: 0, to: 0, side: 0, ride, down: 0, vx: 0, vy: 0, vz: 0 };
    });
    reset(saved); controls(); resize(); setMode('intro');
    $('loading').hidden = true; $('start').hidden = false; $('start').focus();
    renderer.setAnimationLoop(frame);
    /** @type {any} */ (window).game = { car, run, world, pubs, npcs, people, keys, stick, tick, draw, renderer, drink, order, speak, sayFrom, react, fronts, camera, hush, hud, snack, tipsy, kebabs, voice: () => voice?.buffer?.duration ?? 0, setGoal, state: () => mode };
  } catch (e) {
    console.error(e);
    $('loadtext').textContent = 'Mesto sa nepodarilo načítať. Obnov stránku. Lokálne ju spusti cez webový server.';
  }
}

const hot = /** @type {any} */ (window).claude?.hot;
hot?.snapshot(() => mode === 'load' ? {} : { run: { ...run, toast: 0, routeAt: 0, hitAt: -9, stopped: 0, cityAt: 0, speakAt: 0.5, lineEnd: 0 }, car: { x: car.x, z: car.z, a: car.a }, done: pubs.filter(p => p.done).map(p => p.name) });
if (hot?.ready) hot.ready(boot); else boot(null);
