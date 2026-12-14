// Boot (zorzo-site LLD, "Modules"): the intro and the sections below the hero (their parts, the career strip and
// their entrance)
// first, then the published data, then the brain when this browser can draw it and the visitor has not asked for
// reduced motion. The question box works either way.
// Three.js is imported only on that path, so a visitor without 3D never downloads it.

import { ask } from "./data/api.js";
import { loadPublished } from "./data/published.js";
import { startAsk } from "./ui/ask.js";
import { initCareer } from "./ui/career.js";
import { initDisclose } from "./ui/disclose.js";
import { startHealth } from "./ui/health.js";
import { startHubs } from "./ui/hubs.js";
import { startIntro } from "./ui/intro.js";
import { initReveal } from "./ui/reveal.js";
import { startTurnstile } from "./ui/turnstile.js";
import { $, fetchJson, REDUCED, webglAvailable } from "./util.js";

const stage = $("stage");
startIntro();
initDisclose($("content"));
initCareer($("career"));
initReveal(document.querySelectorAll("#content .block"));
const apiHealth = startHealth();   // the first check runs while the data and the brain load

// the brain's files load while the published data does
const brainFiles = !REDUCED && webglAvailable()
  ? Promise.all([import("./scene/scene.js"), import("./scene/layout.js"), fetchJson("/assets/data/brain.json")])
  : null;
brainFiles?.catch(() => {});   // a failure here only means no brain; it is handled below

const published = await loadPublished();   // never fails: without data, an empty corpus

let scene = null;
if (brainFiles) {
  try {
    const [{ createScene }, { unpackBrain }, brain] = await brainFiles;
    scene = createScene({ canvas: $("scene"), stage, brain: unpackBrain(brain), chunks: published.corpus.chunks, entities: published.entities });
  } catch (err) {
    console.error(err);   // the still image stays; asking still works
    scene?.fail();        // a scene already running stops through its own failure path
    scene = null;
  }
}
stage.classList.toggle("no-gl", !scene);
stage.classList.remove("no-js");   // in case the page's fallback timer fired on a slow load
const bot = startTurnstile({ container: $("turnstile"), triggers: [$("ask"), $("askExamples")] });
const answer = startAsk({ scene, stage, ask, published, health: apiHealth, bot });
// the hubs after the answer: a chunk's card says how it relates to the answer on screen
if (scene) {
  try {
    startHubs(scene, stage, { chunks: published.corpus.chunks, relation: answer.relation, onChange: answer.onChange });
  } catch (err) {
    console.error(err);
    scene.fail();   // the answer goes on without the brain
  }
}
stage.classList.add("ready");
