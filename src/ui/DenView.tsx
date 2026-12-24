import React, { useEffect, useRef, useState } from "react";
import { soundEngine } from "../audio/soundEngine.ts";
import { ECONOMY_CONFIG, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { drawCreature, getEffectiveWorldScale, renderArenaSnapshot, type CameraState } from "../render/canvasRenderer.ts";
import { drawDen, drawDrift, getStruckObject, type DenLook, type FeedingLook } from "../render/denStage.ts";
import { FightReadout } from "../render/fightReadout.ts";
import { ParticlePool } from "../render/particles.ts";
import { say, sayWrapped } from "../render/waterText.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { DEN_CONFIG, createDenPlan, getGateEntered, getGateEntry, getGateNear, type DenGate, type DenPlan } from "../sim/den.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import type { HuntBossId } from "../sim/materials.ts";
import { getModifierSpec } from "../sim/bossModifiers.ts";
import { getFullness, getHuntKey, getMealPrice, type DenLadder } from "../sim/feeding.ts";
import { REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { MATERIAL_SPECS } from "../sim/materials.ts";
import type { BossDifficulty, CreatureBlueprint, CreatureEntity, HunterProfile, PlayerModifiers } from "../sim/types.ts";
import { makeModel } from "./body/bodyArt.ts";
import { GateFeeding, getMorsels, type FeedingActions, type Morsel } from "./gateFeeding.ts";
import { isLearned, learn } from "./hints.ts";
import type { DenState } from "./useCoopRoom.ts";
import { useWaterView, type WaterViewProps } from "./useWaterView.ts";

const SEND_EVERY_SEC = 0.1;
/** A friend that has not been heard from is not at a gate. */
const FRIEND_FRESH_MS = 2000;
const GUEST_DASH_AGAIN_SEC = 1;
const TIER_WORDS: Readonly<Record<BossDifficulty, string>> = { NORMAL: "Normal", HARD: "Hard", NIGHTMARE: "Nightmare" };

/** Where a hunter in the den is, as the other one hears it. */
export interface DenPosition {
  x: number;
  y: number;
  angle: number;
  gateId: string | null;
}

export interface DenRoom {
  code: string;
  isLinkCopied: boolean;
  friend: { name: string; blueprint: CreatureBlueprint } | null;
  isGuest: boolean;
}

interface DenViewProps extends WaterViewProps, FeedingActions {
  hunter: HunterProfile;
  modifiers: PlayerModifiers;
  /** Which gates are open and what their bosses have eaten: the host's when you hunt together. */
  den: DenState;
  /** Where you come in. */
  entry: { x: number; y: number };
  /** The gate that opened with the last kill. */
  openedGateId: string | null;
  /** The next dash through this gate leads straight back to its boss. */
  returnGateId: string | null;
  isFirstVisit: boolean;
  /** Nothing was hunted yet: the way down is still walled up (docs/UI_DESIGN.md, "The wall"). */
  isNew: boolean;
  room: DenRoom | null;
  /** Something went wrong with the connection. */
  note: string | null;
  friendRef: React.RefObject<(DenPosition & { at: number }) | null>;
  onMove: (position: DenPosition) => void;
  onCallFriend: () => void;
  onEnterGate: (gate: DenGate) => void;
}

const getLadderKey = ({ open, beaten, hungry }: DenLadder): string => [open, beaten, hungry].join();

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (from: number, to: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The chamber stays whole on screen. Below it the picture steps back until every boss's den fits. */
function followInDen(camera: CameraState, { middle }: DenPlan, me: { x: number; y: number }, dt: number): CameraState {
  const below = smooth(230, 560, me.y);
  const x = lerp(me.x * 0.1, middle.x + (me.x - middle.x) * 0.5, below);
  const y = lerp(me.y * 0.12, middle.y + (me.y - middle.y) * 0.2, below);
  const k = 1 - Math.exp(-6 * dt);
  return { x: lerp(camera.x, x, k), y: lerp(camera.y, y, k), zoom: lerp(camera.zoom, lerp(0.9, 0.7, below), k) };
}

/** Home. Everything in it is something you swim to and strike or dash through (docs/UI_DESIGN.md). */
export const DenView: React.FC<DenViewProps> = (props) => {
  const propsRef = useRef(props);
  propsRef.current = props;
  const view = useWaterView(props, () => !view.isLeaving());
  /** The open gates of the picture. They wait while the body view covers them, where you may become another hunter. */
  const [ladder, setLadder] = useState(props.den.ladder);
  const feedingRef = useRef(new GateFeeding());
  const openedGateRef = useRef(props.openedGateId);
  const hasMovedRef = useRef(false);
  const whereRef = useRef(props.entry);

  useEffect(() => {
    const { bodyView, hunter, modifiers } = propsRef.current;
    const { cameraRef, inputRef } = view;
    const plan = createDenPlan(ladder);
    const feeding = feedingRef.current;
    const hasChanged = (): boolean => getLadderKey(propsRef.current.den.ladder) !== getLadderKey(ladder);
    let worn = hunter.blueprint;
    let grown = modifiers;
    const isWalled = propsRef.current.isNew && !isLearned("WALL");
    const sim = new ArenaSimulation({ seed: 1, playerBlueprint: worn, playerModifiers: grown, den: { plan, at: whereRef.current, isWalled } });
    const localId = sim.getPlayer().id;
    const readout = new FightReadout();
    const particles = new ParticlePool();
    const start = performance.now();
    const look: DenLook = {
      time: 0,
      hunter: sim.getPlayer(),
      clears: [],
      trophyHitAt: {},
      conchHitAt: -99,
      openedGate: null,
      gateLights: null,
      fullness: {},
      fedForms: {},
      feeding: null,
      wallLeft: sim.den!.wallLeft,
      wallHitAt: -99,
    };
    let last = start;
    let acc = 0;
    let rafId = 0;
    let sentAt = -1;
    let guestDashAt = -99;
    let wasStriking = false;
    let friend: { blueprint: CreatureBlueprint; model: CreatureEntity; x: number; y: number; angle: number } | null = null;
    cameraRef.current = followInDen({ x: 0, y: 0, zoom: 0.9 }, plan, sim.getPlayer(), 99);

    const strikeThings = (): void => {
      const isStriking = !bodyView.isOpen && inputRef.current.firePrimary;
      const struck = isStriking && !wasStriking ? getStruckObject(sim.getSnapshot(), localId) : null;
      wasStriking = isStriking;
      if (!struck) return;
      if (struck === "CONCH") {
        look.conchHitAt = look.time;
        soundEngine.play("CONCH");
        propsRef.current.onCallFriend();
      } else {
        look.trophyHitAt[struck] = look.time;
        soundEngine.play("COLLISION_THUD", 0.7);
      }
    };

    const stepFriend = (dt: number): void => {
      const { room, friendRef } = propsRef.current;
      const heard = friendRef.current;
      if (!room?.friend || !heard) {
        friend = null;
        return;
      }
      if (friend?.blueprint !== room.friend.blueprint) {
        friend = { ...heard, ...friend, blueprint: room.friend.blueprint, model: makeModel(room.friend.blueprint) };
      }
      const k = 1 - Math.exp(-9 * dt);
      const turn = Math.atan2(Math.sin(heard.angle - friend.angle), Math.cos(heard.angle - friend.angle));
      friend.x += (heard.x - friend.x) * k;
      friend.y += (heard.y - friend.y) * k;
      friend.angle += turn * k;
    };

    const getFriendGate = (): string | null => {
      const heard = propsRef.current.friendRef.current;
      return heard && performance.now() - heard.at < FRIEND_FRESH_MS ? heard.gateId : null;
    };

    const tryGate = (): void => {
      if (view.isLeaving() || hasChanged()) return;
      const entered = getGateEntered(plan, sim.getPlayer());
      if (!entered) return;
      const { room, onEnterGate } = propsRef.current;
      if (room?.friend && getFriendGate() !== entered.id) return;
      if (room?.isGuest) {
        // The host starts the hunt for both
        if (look.time - guestDashAt < GUEST_DASH_AGAIN_SEC) return;
        guestDashAt = look.time;
        onEnterGate(entered);
      } else {
        view.leave(() => propsRef.current.onEnterGate(entered));
      }
    };

    const frame = (now: number): void => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const { isPanelOpen, room, onMove, hunter: h } = propsRef.current;
      if (hasChanged() && bodyView.shown === 0) {
        const next = propsRef.current.den.ladder;
        const fed = plan.gates.find((g) => g.id === feeding.gateId);
        const isOpen = Boolean(fed && createDenPlan(next).gates.find((g) => g.id === fed.id)!.isOpen);
        openedGateRef.current = fed && isOpen && !fed.isOpen ? fed.id : null;
        // A mouth that closes again pushes you out
        if (fed?.isOpen && !isOpen && (whereRef.current.x - fed.x) * fed.side > -70 && Math.abs(whereRef.current.y - fed.y) < 90) {
          whereRef.current = getGateEntry(fed.id);
        }
        setLadder(next);
      }
      look.time = (now - start) / 1000;
      let input = bodyView.isOpen || isPanelOpen || view.isLeaving() ? NEUTRAL_INPUT : inputRef.current;
      const isGuestHere = Boolean(room?.isGuest && room.friend);
      const near = getGateNear(plan, sim.getPlayer());
      const feedable = near && !isGuestHere && !bodyView.isOpen && !hasChanged() && GateFeeding.isFeedable(h, near) ? near : null;
      feeding.update(dt, feedable, input, h, propsRef.current);
      if (feedable && input.firePrimary) input = { ...input, firePrimary: false };
      if (bodyView.isOpen) sim.den?.calm();
      else if (!view.isLeaving() && bodyView.shown === 0 && bodyView.isLessonDue()) bodyView.startLesson();
      const { blueprint } = h;
      if (!bodyView.isOpen && (blueprint !== worn || propsRef.current.modifiers !== grown)) {
        worn = blueprint;
        grown = propsRef.current.modifiers;
        sim.swapPlayerBlueprint(worn, grown);
      }
      if (!isPanelOpen) {
        for (acc += dt; acc >= SIM_CONFIG.dt; acc -= SIM_CONFIG.dt) {
          const stepped = sim.step(input);
          particles.ingestSnapshot(stepped, localId);
          particles.update(SIM_CONFIG.dt);
          for (const cue of stepped.cues) soundEngine.play(cue.kind, cue.intensity);
          const { wallLeft } = sim.den!;
          if (wallLeft !== look.wallLeft) {
            look.wallLeft = wallLeft;
            look.wallHitAt = look.time;
            if (wallLeft === 0) learn("WALL");
          }
          tryGate();
        }
        strikeThings();
      }
      stepFriend(dt);
      const snap = sim.getSnapshot();
      const me = snap.creatures.find((c) => c.id === localId)!;
      whereRef.current = { x: me.x, y: me.y };
      hasMovedRef.current ||= input.firePrimary || Math.hypot(input.moveX, input.moveY, input.throttle) > 0;
      const gate = getGateNear(plan, me);
      const openGate = gate?.isOpen ? gate : null;
      if (look.time - sentAt > SEND_EVERY_SEC) {
        sentAt = look.time;
        onMove({ x: me.x, y: me.y, angle: me.angle, gateId: openGate?.id ?? null });
      }

      const canvas = view.beginFrame(me);
      if (!canvas) return;
      const { ctx, width, height } = canvas;
      if (!isPanelOpen) cameraRef.current = followInDen(cameraRef.current, plan, me, dt);
      const camera = cameraRef.current;
      const scale = getEffectiveWorldScale(width, height, 0, false, camera);
      const halfW = width / scale / 2 + 40;
      const halfH = height / scale / 2 + 40;
      const world = { left: camera.x - halfW, right: camera.x + halfW, top: camera.y - halfH, bottom: camera.y + halfH };
      look.hunter = me;
      look.clears = h.clears;
      const opened = plan.gates.find((g) => g.id === openedGateRef.current);
      if (opened && !look.openedGate) {
        // Its roots wait to give way until you see them
        const isIn = (at: number, from: number, to: number): boolean => at > from + 100 && at < to - 100;
        const isSeen = isIn(opened.x, world.left, world.right) && isIn(opened.y, world.top, world.bottom);
        look.openedGate = isSeen ? { id: opened.id, at: look.time } : null;
        if (isSeen) soundEngine.play("BOSS_PART_BREAK", 0.6);
      }
      const friendGate = getFriendGate();
      const morsels = feedable ? getMorsels(h, feedable) : [];
      look.fedForms = propsRef.current.den.fedForms;
      look.fullness = isGuestHere ? {} : Object.fromEntries(plan.gates.filter((g) => g.isHungry).map((g) => [g.id, getFullness(h, g.bossId, g.difficulty)]));
      look.feeding = feedable && describeFeeding(feeding, feedable, morsels, h);
      look.gateLights = room?.friend && openGate ? { gateId: openGate.id, mine: true, friend: friendGate === openGate.id } : null;
      const isBodyShown = bodyView.shown > 0;
      const shown = isBodyShown ? { ...snap, creatures: snap.creatures.filter((c) => c.id !== localId) } : snap;
      const pal = friend;
      renderArenaSnapshot(ctx, shown, particles, {
        width,
        height,
        timeSec: look.time,
        camera,
        showCallouts: false,
        hideHpBars: true,
        aimWorld: null,
        localCreatureId: localId,
        drawPlace: () => drawDen(ctx, plan, world, opened && !look.openedGate ? { ...look, openedGate: { id: opened.id, at: Infinity } } : look),
        drawBelow: () => {
          if (!pal) return;
          ctx.save();
          ctx.translate(pal.x, pal.y);
          ctx.rotate(pal.angle);
          drawCreature(ctx, pal.model, look.time, true, false, true);
          ctx.restore();
        },
      });
      drawDrift(ctx, width, height, camera, scale, look.time);
      if (!isBodyShown) {
        const toScreen: ToScreen = (x, y) => [width / 2 + (x - camera.x) * scale, height / 2 + (y - camera.y) * scale];
        const isInspecting = view.inspectRef.current;
        const isAtDummy = Math.hypot(me.x - DEN_CONFIG.dummy.x, me.y - DEN_CONFIG.dummy.y) < DEN_CONFIG.dummyTemperPx * 0.75;
        if (isAtDummy || me.hp < me.maxHp || (isInspecting && !gate)) {
          const nearby = isAtDummy ? snap : { ...snap, creatures: [me] };
          readout.update(nearby, localId, dt, () => soundEngine.play("HEARTBEAT"));
          readout.draw(ctx, nearby, {
            width,
            height,
            camera,
            localId,
            isInspecting: isInspecting && !gate,
            getHint: view.getHint,
            getKey: view.getKey,
          });
        }
        drawDenWords({
          ctx,
          width,
          height,
          toScreen,
          plan,
          look,
          me,
          gate,
          morsel: morsels[feeding.selected],
          canFeed: feedable !== null,
          isTooPoor: feeding.sinceTooPoor < 1.6,
          isInspecting,
          hasMoved: hasMovedRef.current,
          isFriendHere: friendGate !== null && friendGate === openGate?.id,
          bodyKey: bodyView.isFresh && bodyView.hasNews() ? view.getKey("BODY") : null,
          dashKey: view.getHint("DASH"),
          inspectKey: view.getHint("INSPECT"),
          strikeKey: view.getKey("LMB"),
          moveKeys: view.deviceRef.current === "PAD" ? "Left stick" : "W A S D",
          props: propsRef.current,
        });
      }
      view.endFrame(canvas, me, dt);
    };
    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      view.releaseAll();
      bodyView.close();
    };
    // Only a different set of open gates changes the den itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ladder]);

  return <canvas {...view.canvasProps} />;
};

function describeFeeding(feeding: GateFeeding, gate: DenGate, morsels: readonly Morsel[], hunter: HunterProfile): FeedingLook {
  const fed = hunter.meals[gate.id]?.partId;
  return {
    gateId: gate.id,
    morsels: morsels.map((m, i) => ({ material: m.material, isFed: m.partId === fed, isSelected: i === feeding.selected })),
    tier: gate.difficulty === "NORMAL" ? 1 : gate.difficulty === "HARD" ? 2 : 3,
    progress: feeding.progress,
    flow: feeding.flow,
  };
}

type ToScreen = (x: number, y: number) => [number, number];

interface WordsScene {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  toScreen: ToScreen;
  plan: DenPlan;
  look: DenLook;
  me: CreatureEntity;
  gate: DenGate | null;
  /** The part you would feed. */
  morsel: Morsel | undefined;
  canFeed: boolean;
  isTooPoor: boolean;
  isInspecting: boolean;
  hasMoved: boolean;
  isFriendHere: boolean;
  bodyKey: string | null;
  dashKey: string | null;
  inspectKey: string | null;
  strikeKey: string;
  moveKeys: string;
  props: DenViewProps;
}

/** At most one thing speaks at a time: whatever you are next to. */
function drawDenWords(scene: WordsScene): void {
  const { ctx, width, height, toScreen, look, me, gate, isInspecting, props } = scene;
  if (props.note) say(ctx, props.note, width / 2, height * 0.12, { size: 18 });
  if (props.isFirstVisit && !scene.hasMoved) {
    say(ctx, "ABYSSAL HUNTER", width / 2, height * 0.2, { size: Math.max(30, Math.min(68, width * 0.055)), weight: 800 });
    say(ctx, scene.moveKeys, ...toScreen(me.x, me.y + 92), { size: 19 });
    return;
  }
  if (scene.bodyKey) say(ctx, scene.bodyKey, ...toScreen(me.x, me.y - 84 - Math.abs(Math.sin(look.time * 3)) * 6), { size: 19 });
  if (gate) return drawGateWords(scene, gate);
  if (look.wallLeft > 0 && me.y > 150) {
    say(ctx, `${scene.strikeKey}: break through`, ...toScreen(0, me.y < 372 ? 440 : 300), { size: 24, weight: 700 });
    return;
  }
  const isNear = (at: { x: number; y: number }): boolean => Math.hypot(me.x - at.x, me.y - at.y) < DEN_CONFIG.reachPx + 40;
  const { conch, hooks, dummy } = DEN_CONFIG;
  if (isNear(conch)) {
    const [x, y] = toScreen(conch.x, conch.y - 66);
    const { room } = props;
    if (!room) say(ctx, "Strike to call a friend", x, y);
    else if (room.friend) say(ctx, isInspecting ? room.friend.name : "Your friend is here", x, y);
    else {
      say(ctx, room.code, x, y - 24, { size: 21, weight: 700 });
      say(ctx, room.isLinkCopied ? "Link copied. Send it to a friend" : "Your friend types this code", x, y);
    }
    return;
  }
  const hook = hooks.findIndex(isNear);
  if (hook >= 0 && isInspecting) {
    const [x, y] = toScreen(hooks[hook].x, hooks[hook].y + 92);
    say(ctx, describeTrophy(REAL_BOSS_IDS[hook], props.hunter.clears), x, y);
    return;
  }
  if (isInspecting && isNear(dummy)) {
    const weapon = me.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
    say(ctx, weapon ? "It strikes back once you hit it" : "You wear no weapon", ...toScreen(dummy.x, dummy.y + 130));
  }
}

function describeTrophy(bossId: HuntBossId, clears: readonly string[]): string {
  const { name } = getBossSpec(bossId, "NORMAL");
  const beaten = (Object.keys(TIER_WORDS) as BossDifficulty[]).filter((d) => clears.includes(getHuntKey(bossId, d)));
  return beaten.length > 0 ? `${name}, beaten on ${beaten.map((d) => TIER_WORDS[d]).join(", ")}` : "An empty hook";
}

/** What to do about a mouth that is still closed. */
function describeClosed(plan: DenPlan, gate: DenGate): string {
  const tiers = Object.keys(TIER_WORDS) as BossDifficulty[];
  const before = tiers[tiers.indexOf(gate.difficulty) - 1];
  if (!before) {
    const bossId = REAL_BOSS_IDS[REAL_BOSS_IDS.indexOf(gate.bossId) - 1];
    return `Opens after ${getBossSpec(bossId, gate.difficulty).name}`;
  }
  const left = plan.gates.filter((g) => g.difficulty === before && !g.isBeaten).length;
  return `Can be fed open once every boss is beaten on ${TIER_WORDS[before]}. ${left} left.`;
}

function drawGateWords(scene: WordsScene, gate: DenGate): void {
  const { ctx, width, toScreen, me, isInspecting, dashKey, props, plan, morsel, canFeed } = scene;
  // Its name stands over the den, where it covers no other gate. What to press stands beside you
  const shaft = plan.shafts.find((s) => s.bossId === gate.bossId)!;
  const [x, above] = toScreen(shaft.x, shaft.top - 75);
  const y = Math.max(40, above);
  const { food, meals, essence } = props.hunter;
  const explain = (text: string): void => {
    sayWrapped(ctx, text, Math.max(190, Math.min(width - 190, x)), y + 28, 340);
  };
  const sayBelow = (text: string, row = 0): void => say(ctx, text, ...toScreen(me.x, me.y + 90 + row * 30), { size: 17 - row * 2 });
  const spec = getBossSpec(gate.bossId, gate.difficulty);
  const title = gate.difficulty === "NORMAL" ? spec.name : `${spec.name}, ${TIER_WORDS[gate.difficulty]}`;
  const strike = scene.strikeKey;
  if (canFeed && scene.isTooPoor) sayBelow(`Not enough Essence: ${essence.unspent}`);
  if (!gate.isOpen) {
    say(ctx, gate.isHungry ? title : "Overgrown", x, y, { size: gate.isHungry ? 24 : 21, weight: 700 });
    if (!gate.isHungry) {
      if (isInspecting) explain(describeClosed(plan, gate));
      return;
    }
    if (!canFeed) return;
    const price = ECONOMY_CONFIG.openPrice[gate.difficulty];
    const inside = food[gate.id] ?? 0;
    say(ctx, `${inside} / ${price} Essence`, x, y + 28, { size: 17 });
    if (!scene.isTooPoor) sayBelow(`Hold ${strike}: feed it`);
    if (inside > 0 && !scene.isTooPoor) sayBelow(`Tap: take it back`, 1);
    if (isInspecting) {
      sayWrapped(ctx, `Full, this hunt opens. Win once and it stays open. Until then you can take everything back. You have ${essence.unspent} Essence.`, Math.max(190, Math.min(width - 190, x)), y + 56, 340);
    }
    return;
  }
  say(ctx, title, x, y, { size: 24, weight: 700 });
  const isWaiting = Boolean(props.room?.friend) && !scene.isFriendHere;
  const dash = dashKey ? `${dashKey}: dash through` : "Dash through";
  say(ctx, isWaiting ? "Wait for your friend" : dash, ...toScreen(me.x, me.y - 78));
  const form = getModifierSpec(gate.bossId, props.den.fedForms[gate.id]);
  const price = canFeed ? getMealPrice(props.hunter, gate.bossId, gate.difficulty) : null;
  const isFed = morsel !== undefined && meals[gate.id]?.partId === morsel.partId;
  if (canFeed && !scene.isTooPoor) {
    if (morsel && !isFed) sayBelow(`Hold ${strike}: ${morsel.form.name}, ${price} Essence`);
    else if (isFed || gate.isHungry) sayBelow(`Tap ${strike}: take it back`);
  }
  if (!isInspecting) {
    if (form) say(ctx, form.name, x, y + 28, { size: 16, alpha: 0.85 });
    if (scene.inspectKey) say(ctx, `${scene.inspectKey}: details`, x, y + (form ? 52 : 28), { size: 14, alpha: 0.7 });
    return;
  }
  const shown = morsel?.form ?? form;
  const parts = spec.breakables.map((b) => b.name).join(" and the ");
  const pays = morsel && `A kill then pays ${ECONOMY_CONFIG.mealMaterials} extra ${MATERIAL_SPECS[morsel.material].name}. You have ${essence.unspent} Essence.`;
  explain(
    [
      shown ? `${shown.name}: ${shown.hint}` : `Breaking the ${parts} gives their material.`,
      pays,
      props.returnGateId === gate.id ? "This way leads straight back to it." : "",
    ]
      .filter(Boolean)
      .join(" ")
  );
}
