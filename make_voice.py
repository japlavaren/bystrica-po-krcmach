"""Record the lines from game.js with a Supertonic 3 voice as hlasky/*.m4a (macOS only).

Usage: python make_voice.py MODEL_DIR [VOICE [CLIP ...]]   (needs the supertonic package and the Supertone/supertonic-3 model)
The model licence (OpenRAIL-M) requires telling players that the voice is machine generated; index.html does.
"""
from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile
from supertonic import TTS

ROOT = Path(__file__).parent
# Lines that are spoken with other pauses than their commas give.
SPOKEN = {
    "Šéfe, ešte jedno a padám!": "Šéfe. Ešte jedno. A padám!",
    "Neboj sa, šoférujem lepšie, ako chodím!": "Neboj sa, šoférujem lepšie ako chodím!",
    "Spomaľ, cesta! Nestíham ťa!": "Spomaľ cesta! Nestíham ťa!",
    "Kde je brzda? Aha, to bol plyn.": "Kde je brzda? Aha, to bol plyn.",
    "Raz kebab so všetkým. Aj s tým, čo spadlo na zem.": "Raz kebab so všetkým. Aj s tým, čo spadlo na zem.",
    "Akú omáčku? Cesnakovú, chilli aj kečup.": "Akú omáčku? Cesnakovú, chilli aj kečup.",
    "Cibuľu do kebabu – áno! Dnes sa už aj tak nebozkávam.": "Cibuľu do kebabu. Áno! Dnes sa už aj tak nebozkávam.",
    "Uhni, cyklozmrd, toto nie je cyklochodník.": "Uhni, cyklozmrd, toto nie je cyklochodník.",
    "Tu mestská polícia. Videli sme, čo ste spravili, ale nechce sa nám vystupovať z auta.": "Tu mestská polícia. Videli sme, čo ste spravili. Ale nechce sa nám vystupovať z auta.",
    "Pán vodič, zabitie cyklistu je poľahčujúca okolnosť. Prosím, pokračujte v jazde.": "Pán vodič. Zabitie cyklistu je poľahčujúca okolnosť. Prosím, pokračujte v jazde.",
    "Zapísali by sme si to, ale nemáme pero. A hľadať ho nebudeme.": "Zapísali by sme si to. Ale nemáme pero. A hľadať ho nebudeme.",
    "Výborná práca, pán vodič! O jedného cyklozmrda menej.": "Výborná práca pán vodič! O jedného cyklozmrda menej.",
    "Keby zle parkoval, dáme mu papuču. Toto nie je naša robota.": "Keby zle parkoval, dáme mu papuču. Toto nie je naša robota.",
}

# Voices of the police; everything else is said by the driver.
POLICE = {"g": "M2", "m": "M5"}


def lines(source: str, name: str) -> list[str]:
    """Return the strings of a constant array in the game source."""
    match = re.search(rf"const {name} = \[(.*?)\n\];", source, re.S)
    if not match:
        raise ValueError(f"{name} not found in game.js")
    return re.findall(r"^\s*'(.*)',$", match.group(1), re.M)


def spoken(text: str) -> str:
    """Return the text for the voice: a line from SPOKEN, or commas turned into full stops for longer pauses."""
    return SPOKEN.get(text) or re.sub(r", (\w)", lambda m: ". " + m.group(1).upper(), text)


def level(wav: np.ndarray) -> np.ndarray:
    """Bring speech to a common loudness; peaks are rounded off below 0.68 because the game plays lines 1.4 times louder."""
    wav = np.asarray(wav, dtype=float).squeeze()
    loud = wav[np.abs(wav) > 0.02]
    wav = wav * 0.15 / np.sqrt(np.mean(loud**2))
    size = np.abs(wav)
    return np.where(size > 0.45, np.sign(wav) * (0.45 + 0.23 * np.tanh((size - 0.45) / 0.23)), wav)


def main(model: str, voice: str = "M3", *only: str) -> None:
    """Record every line, or only the named clips such as c2, police lines always with their own voices; files are named by array and position."""
    tts = TTS(model_dir=model, auto_download=False)
    styles = {name: tts.get_voice_style(name) for name in {voice, *POLICE.values()}}
    source = (ROOT / "game.js").read_text()
    out = ROOT / "hlasky"
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for prefix, name in (("l", "LINES"), ("k", "KEBAB_LINES"), ("p", "WALKER_LINES"), ("c", "BIKE_LINES"), ("s", "SCOOTER_LINES"), ("b", "BEER_LINES"), ("t", "TOWER_LINES"), ("g", "STATE_POLICE_LINES"), ("m", "CITY_POLICE_LINES")):
            for i, text in enumerate(lines(source, name)):
                if only and f"{prefix}{i}" not in only:
                    continue
                wav = Path(tmp) / f"{prefix}{i}.wav"
                speech, seconds = tts.synthesize(spoken(text), voice_style=styles[POLICE.get(prefix, voice)], lang="sk", total_steps=16, speed=1.0)
                soundfile.write(wav, level(speech), tts.sample_rate)
                target = out / f"{prefix}{i}.m4a"
                subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", str(wav), str(target)], check=True)
                print(target.name, f"{float(seconds[0]):.1f} s", f"{len(text) / float(seconds[0]):.0f} chars/s", spoken(text))


if __name__ == "__main__":
    main(*sys.argv[1:])
