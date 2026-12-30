# Bystrica po krčmách

3D hra v prehliadači. Jazdíš autom po skutočnej Banskej Bystrici z krčmy do krčmy a v každej si dáš aspoň jedno pivo. Čím viac promile, tým horšie auto poslúcha.

**Hrať:** https://bystrica-po-krcmach.netlify.app/

Funguje na počítači aj na mobile, nič sa neinštaluje.

> Je to len hra. Naozaj si zavolaj taxík.

## Pravidlá

Začínaš pri Europa SC a postupne navštíviš sedem krčiem:

1. Bernardov dvor
2. Klubovňa
3. Mefisto
4. Bosorka
5. Krčmička Gól
6. Pod Lampou
7. Zlatá rudlovská krčmička

- Jedno pivo pridá 0,5 ‰. Viac ako 5 ‰ mať nemôžeš, potom ti už krčmár nenaleje.
- Vyhráš, keď v poslednej krčme dosiahneš 5 ‰. Cestou do nej rýchlejšie vytriezvieš na 4,4 ‰, takže ťa tam čakajú aspoň dve pivá.
- Čipsy, korbáčik alebo kebab promile neznížia, ale volant bude chvíľu lepšie poslúchať.
- Na jednom mieste zješ najviac dva kebaby.
- Po objednaní piva alebo kebabu auto stojí, kým neskončí hláška.
- Rozbité auto ťa stojí 500 bodov.

## Ovládanie

| Kláves | Čo robí |
|---|---|
| W A S D alebo šípky | jazda |
| Medzerník | ručná brzda |
| E | objednať pivo alebo kebab (auto musí stáť) |
| R, F | čipsy, korbáčik v krčme |
| M | mapa |
| H | návrat auta na cestu |
| T | zvuk |
| Esc | pauza |

Na mobile je vpravo dole joystick: do strán zatáčaš, hore je plyn, dole brzda. Keď stojíš a držíš ho dole, cúvaš.

## Spustenie na vlastnom počítači

Treba Python 3 a pripojenie na internet, lebo knižnica three.js a písma sa načítavajú zo siete.

```sh
python3 serve.py
```

Potom otvor http://127.0.0.1:8790/. Po úprave súborov stačí obnoviť stránku, nič sa nekompiluje.

## Súbory

| Súbor | Obsah |
|---|---|
| `index.html` | úvodná obrazovka, ukazovatele a vzhľad |
| `game.js` | pravidlá, jazda, premávka, polícia, ovládanie, zvuk a texty hlášok |
| `world.js` | terén, cesty, budovy, stromy a zaparkované autá |
| `facades.js` | textúry fasád |
| `car.js` | modely áut |
| `people.js`, `cyclist.js` | chodci, kolobežkári a cyklisti |
| `shape.js` | skladanie modelov z jednoduchých tvarov |
| `city.json` | mapa mesta |
| `hlasky/` | nahrávky hlášok a grgov |
| `hlasky.txt` | prehľad hlášok podľa kategórií |
| `serve.py` | lokálny server |
| `build_data.py` | vytvorí `city.json` z dát OpenStreetMap a výškových dlaždíc |
| `make_voice.py` | nahrá hlášky počítačovým hlasom (iba macOS) |

## Zmena hlášok

Hra číta texty z `game.js`, súbor `hlasky.txt` je len prehľad. Po zmene textu treba hlášku znova nahrať. Potrebuješ balík `supertonic` a stiahnutý model Supertonic 3:

```sh
python make_voice.py PRIECINOK_S_MODELOM M3 l5 k2
```

`M3` je hlas. `l5` a `k2` sú názvy nahrávok, bez nich sa nahrajú všetky. Písmeno určuje kategóriu a číslo poradie v zozname od nuly:

| Písmeno | Kategória |
|---|---|
| `l` | náhodné počas jazdy |
| `b` | po objednaní piva |
| `k` | kebab |
| `p`, `c`, `s` | chodec, cyklista, kolobežkár |
| `t` | hodinová veža |
| `g`, `m` | štátna polícia, mestská polícia (majú vlastné hlasy) |
| `n` | grgy (skutočné nahrávky, `make_voice.py` ich nevytvára) |

Keď hlášku zo zoznamu vyhodíš alebo vložíš do stredu, posunú sa čísla všetkých ďalších nahrávok v kategórii.

## Zdroje a licencie

- **Mapa a krčmy:** © prispievatelia [OpenStreetMap](https://www.openstreetmap.org/copyright), licencia ODbL.
- **Terén:** [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- **Grafika:** knižnica [three.js](https://threejs.org/), licencia MIT.
- **Hlas:** vytvoril ho počítač modelom Supertonic 3. Jeho licencia OpenRAIL-M vyžaduje, aby to hráči vedeli.
- **Grgy:** z Wikimedia Commons, zostrihané a s upravenou hlasitosťou.
  - [Burp](https://commons.wikimedia.org/wiki/File:Burp.ogg), ezwa, voľné dielo
  - [Burping10](https://commons.wikimedia.org/wiki/File:Burping10.ogg), Jeuwre, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
  - [Burp](https://commons.wikimedia.org/wiki/File:Burp.opus), HoTxStrike, CC BY-SA 4.0
  - [Roaring Burps](https://commons.wikimedia.org/wiki/File:Roaring_Burps.ogg), Yukterez, CC BY-SA 4.0
  - Burping [4](https://commons.wikimedia.org/wiki/File:Burping_4.ogg), [6](https://commons.wikimedia.org/wiki/File:Burping_6.ogg), [7](https://commons.wikimedia.org/wiki/File:Burping_7.ogg), [8](https://commons.wikimedia.org/wiki/File:Burping_8.ogg), Jason135, CC BY-SA 4.0

Výšky väčšiny budov a fasády sú odhad. Poloha Krčmičky Gól je približná.
