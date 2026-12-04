/* Iron Front — campaign missions (data + objective rules). The runtime lives in game.js.
   Positions are [type, dx, dy] in tiles from each side's HQ (mirrored for the enemy).
   Objective/fail/event callbacks receive a helper `c` (see missionCtx in game.js). */
(function () {
'use strict';
const BASIC = ['power', 'refinery', 'barracks', 'pillbox', 'rifle', 'rocket', 'harvester'];
const ARMOR = BASIC.concat(['factory', 'jeep', 'tank', 'heavy', 'turret', 'radar', 'mlauncher']);
const EVERYTHING = ARMOR.concat(['sam', 'airfield', 'heli', 'jet', 'navalyard', 'gunboat', 'destroyer', 'spy', 'thief', 'silo']);
const without = (list, ...no) => list.filter(t => !no.includes(t));

const MISSIONS = [
  {
    id: 'm1', name: 'Boot Camp', map: 'river', seed: 110101, tod: 'day', weather: false, animals: false,
    brief: 'Commander, welcome to the front. Intelligence has found a small enemy outpost across the river. Set up a working base, train a squad and wipe the outpost off the map.',
    tips: ['Build a Power Plant first — everything else needs power.', 'The Ore Refinery comes with a free Harvester that earns money for you.', 'Select your soldiers and tap the enemy buildings to attack.'],
    player: { credits: 3500, buildings: [['hq', 0, 0]], units: [['rifle', 3, 4, 4]] },
    enemy: { credits: 0, buildings: [['power', 4, 4], ['barracks', 7, 2], ['pillbox', 9, 6], ['pillbox', 5, 9]], units: [['rifle', 4, 6, 6]] },
    ai: null, tech: BASIC,
    objectives: [
      { text: 'Build a Power Plant', done: c => c.have('power') >= 1 },
      { text: 'Build an Ore Refinery', done: c => c.have('refinery') >= 1 },
      { text: 'Build a Barracks', done: c => c.have('barracks') >= 1 },
      { text: 'Have 5 infantry ready', done: c => c.have('rifle') + c.have('rocket') >= 5 },
      { text: 'Destroy the enemy outpost', done: c => c.enemyBuildings() === 0 },
    ],
    fail: [{ text: 'Your HQ was destroyed', when: c => c.have('hq') === 0 }],
  },
  {
    id: 'm2', name: 'Armored Push', map: 'autumn', seed: 220202, tod: 'sunset', weather: true, animals: true,
    brief: 'The enemy is entrenched in the autumn hills. Infantry alone will not break them. Build a War Factory, roll out your tanks and destroy their base. Expect a counter-attack after a few minutes.',
    tips: ['The War Factory needs an Ore Refinery.', 'Rocket Troopers are great against tanks, riflemen against infantry.', 'Use the 1–4 group buttons: hold to save your tanks as a group.'],
    player: { credits: 5000, buildings: [['hq', 0, 0], ['power', 5, 0], ['refinery', 0, 6], ['barracks', 6, 5]], units: [['rifle', 4, 5, 8], ['rocket', 2, 7, 8]] },
    enemy: { credits: 3000, buildings: [['hq', 0, 0], ['power', 5, 0], ['refinery', 0, 6], ['barracks', 6, 5], ['pillbox', 9, 4], ['power', 9, 0]], units: [['rifle', 4, 6, 7], ['tank', 2, 8, 8]] },
    ai: { level: 'easy', attackAfter: 300 }, tech: ARMOR,
    objectives: [
      { text: 'Build a War Factory', done: c => c.have('factory') >= 1 },
      { text: 'Destroy every enemy building', done: c => c.enemyBuildings() === 0 },
    ],
    fail: [{ text: 'Your HQ was destroyed', when: c => c.have('hq') === 0 }],
  },
  {
    id: 'm3', name: 'Night Raid', map: 'river', seed: 330303, tod: 'night', weather: true, animals: false,
    brief: 'No base, no money — just a strike force behind enemy lines. Under cover of darkness, knock out the three Power Plants and the Radar Station that run their defences. Reinforcements are on the way.',
    tips: ['Group your force with the 1–4 buttons and move together.', 'Destroying Power Plants slows the enemy turrets.', 'Reinforcements arrive at 3:00.'],
    player: { credits: 0, buildings: [], units: [['tank', 4, 5, 5], ['heavy', 2, 5, 7], ['rifle', 6, 7, 5], ['rocket', 3, 7, 8], ['jeep', 2, 3, 8]] },
    enemy: { credits: 2000, buildings: [['hq', 0, 0], ['power', 5, 2], ['power', 2, 6], ['power', 8, 7], ['radar', 10, 2], ['turret', 7, 10], ['turret', 11, 6], ['pillbox', 4, 9], ['barracks', 9, 11]], units: [['rifle', 6, 6, 6], ['tank', 2, 8, 4]] },
    ai: { level: 'easy', passive: true }, tech: [],
    track: ['power', 'radar'],
    objectives: [
      { text: 'Destroy the 3 Power Plants', done: c => c.destroyedStart('power') },
      { text: 'Destroy the Radar Station', done: c => c.destroyedStart('radar') },
    ],
    fail: [{ text: 'Your strike force was wiped out', when: c => c.myUnits() === 0 && c.t > 5 }],
    events: [{ at: 180, run: c => c.reinforce([['tank', 3], ['rocket', 4]], 'Reinforcements have arrived!') }],
  },
  {
    id: 'm4', name: 'Hold the Line', map: 'snow', seed: 440404, tod: 'day', weather: true, animals: false,
    brief: 'A blizzard is coming and so is the enemy. Wave after wave will hit your base. Hold out for 8 minutes until the relief column arrives. Whatever happens, the HQ must not fall.',
    tips: ['Turrets and Pillboxes do most of the work — keep them repaired (🔧 Auto).', 'Later waves bring helicopters: build a SAM Site.', 'Keep your army near the base.'],
    player: { credits: 6000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['refinery', 0, 9], ['barracks', 6, 4], ['factory', 10, 1], ['power', 4, 8], ['turret', 9, 7], ['turret', 6, 10], ['pillbox', 12, 5], ['pillbox', 9, 11]], units: [['tank', 3, 8, 8], ['rifle', 6, 10, 9], ['rocket', 4, 11, 8]] },
    enemy: { credits: 0, buildings: [], units: [] },
    ai: null, tech: without(EVERYTHING, 'silo', 'airfield', 'heli', 'jet', 'navalyard', 'gunboat', 'destroyer', 'spy', 'thief'),
    objectives: [{ text: 'Survive until 8:00', done: c => c.t >= 480, timer: 480 }],
    fail: [{ text: 'Your HQ was destroyed', when: c => c.have('hq') === 0 }],
    waves: { start: 35, every: 48, count: 10, make: n => [['rifle', 3 + n], ['rocket', Math.floor(n / 2)], ['tank', Math.floor(n / 2)], ['heavy', n >= 6 ? n - 5 : 0], ['jeep', n % 2], ['heli', n >= 7 ? n - 6 : 0]] },
  },
  {
    id: 'm5', name: 'The Heist', map: 'desert', seed: 550505, tod: 'day', weather: true, animals: true,
    brief: 'The enemy treasury in the canyon is overflowing. We cannot beat their army — but we can rob them blind. Use Investigators to scout and Thieves to empty their Refineries. Steal $6,000.',
    tips: ['Investigators are invisible to enemy units unless very close: infiltrate a building to reveal the whole base.', 'Thieves are not hidden — sneak them around the defences.', 'A Refinery hands over 50% of their money, the HQ 30%.'],
    player: { credits: 2500, buildings: [['hq', 0, 0], ['power', 5, 0], ['barracks', 5, 5]], units: [['spy', 1, 6, 8], ['thief', 2, 7, 8], ['rifle', 4, 8, 6]] },
    enemy: { credits: 9000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['refinery', 6, 4], ['refinery', 2, 9], ['barracks', 9, 1], ['turret', 10, 5], ['turret', 7, 9], ['pillbox', 11, 9], ['pillbox', 4, 12], ['pillbox', 12, 1]], units: [['rifle', 6, 7, 7], ['rocket', 3, 9, 7], ['tank', 2, 10, 8]] },
    ai: null, tech: ['power', 'barracks', 'pillbox', 'rifle', 'rocket', 'spy', 'thief'],
    objectives: [{ text: 'Steal $6,000', done: c => c.stolen() >= 6000, progress: c => '$' + Math.min(6000, c.stolen()) + ' / $6,000' }],
    fail: [{ text: 'Your HQ was destroyed', when: c => c.have('hq') === 0 }],
    events: [{ every: 30, run: c => c.keepRich(9000) }],
  },
  {
    id: 'm6', name: 'Island Hopping', map: 'islands', seed: 660606, tod: 'day', weather: true, animals: false,
    brief: 'The enemy controls the sea lanes from their harbour. Build a navy, sink their Naval Yard and then take the island base.',
    tips: ['Build the Naval Yard at the harbour beside your HQ.', 'Missile Destroyers outrange coastal turrets.', 'Gunboats can shoot down aircraft.'],
    player: { credits: 8000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['refinery', 0, 9], ['barracks', 6, 4], ['factory', 10, 1]], units: [['tank', 2, 8, 8], ['rifle', 4, 9, 7]] },
    enemy: { credits: 6000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['refinery', 0, 9], ['barracks', 6, 4], ['factory', 10, 1], ['navalyard', 7, 8], ['turret', 9, 6], ['turret', 4, 11], ['pillbox', 11, 4]], units: [['gunboat', 2, 7, 11], ['tank', 2, 8, 4]] },
    ai: { level: 'normal', attackAfter: 360 }, tech: without(EVERYTHING, 'silo', 'spy', 'thief', 'airfield', 'jet', 'heli'),
    track: ['navalyard'],
    objectives: [
      { text: 'Build a Naval Yard', done: c => c.have('navalyard') >= 1 },
      { text: 'Destroy the enemy Naval Yard', done: c => c.destroyedStart('navalyard') },
      { text: 'Destroy every enemy building', done: c => c.enemyBuildings() === 0 },
    ],
    fail: [{ text: 'Your HQ was destroyed', when: c => c.have('hq') === 0 }],
  },
  {
    id: 'm7', name: 'Sky Shield', map: 'river', seed: 770707, tod: 'sunset', weather: true, animals: false,
    brief: 'The enemy has built an air force and their helicopters and jets are coming for you. Get SAM Sites up fast, then destroy both of their Airfields.',
    tips: ['Tanks cannot hit aircraft — use SAM Sites, Rocket Troopers, Gunboats or your own Jets.', 'Pillboxes and Buggies also shoot at aircraft.', 'Build an Airfield of your own to strike back.'],
    player: { credits: 7000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['refinery', 0, 9], ['barracks', 6, 4], ['factory', 10, 1], ['sam', 7, 8]], units: [['tank', 2, 8, 8], ['rocket', 4, 9, 7]] },
    enemy: { credits: 8000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['power', 4, 8], ['refinery', 0, 10], ['barracks', 7, 4], ['factory', 10, 1], ['airfield', 9, 8], ['airfield', 13, 4], ['sam', 6, 11]], units: [['heli', 3, 8, 6], ['jet', 2, 10, 6]] },
    ai: { level: 'normal', air: true, attackAfter: 150 }, tech: without(EVERYTHING, 'silo'),
    track: ['airfield'],
    objectives: [{ text: 'Destroy both enemy Airfields', done: c => c.destroyedStart('airfield') }],
    fail: [{ text: 'Your HQ was destroyed', when: c => c.have('hq') === 0 }],
  },
  {
    id: 'm8', name: 'Final Strike', map: 'autumn', seed: 880808, tod: 'night', weather: true, animals: true,
    brief: 'This is it. The enemy command is in the autumn valley with everything they have — including a Missile Silo. Use every weapon in your arsenal and destroy them completely.',
    tips: ['Watch for "enemy missile launched" — move your army!', 'An Investigator in their Radar reveals everything for 3 minutes.', 'Your own Missile Silo can level their defences.'],
    player: { credits: 8000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['refinery', 0, 9], ['barracks', 6, 4], ['factory', 10, 1]], units: [['tank', 3, 8, 8], ['rifle', 6, 9, 7]] },
    enemy: { credits: 4000, buildings: [['hq', 0, 0], ['power', 5, 0], ['power', 0, 5], ['power', 4, 8], ['refinery', 0, 10], ['refinery', 11, 0], ['barracks', 7, 4], ['factory', 10, 4], ['radar', 3, 12], ['airfield', 12, 9], ['silo', 8, 12], ['turret', 13, 6], ['turret', 7, 14], ['sam', 10, 11], ['pillbox', 14, 2]], units: [['tank', 4, 9, 7], ['heavy', 2, 10, 8], ['rifle', 6, 8, 9], ['heli', 2, 11, 6]] },
    ai: { level: 'normal', attackAfter: 240 }, tech: EVERYTHING,
    objectives: [{ text: 'Destroy every enemy building', done: c => c.enemyBuildings() === 0 }],
    fail: [{ text: 'Your HQ was destroyed', when: c => c.have('hq') === 0 }],
  },
];
window.CAMPAIGN = { MISSIONS };
})();
